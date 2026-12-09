import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';
import { createTestServer } from './test-server.mjs';

const directory = await mkdtemp(path.join(tmpdir(), 'extinction-large-upload-'));
const storageOrigin = 'https://extinction1-test-storage.example.invalid';
const bucket = 'extinction1-media-test';
const secret = 'sb_secret_' + crypto.randomUUID();
const objectPath = `/object/${bucket}/`;
const authenticatedPath = `/object/authenticated/${bucket}/`;
const signPath = `/object/upload/sign/${bucket}/`;
const objects = new Map();
const signatures = new Map();
const originalFetch = globalThis.fetch;
let instance;
let session;
let canDelete = true;
let signedBytes = 0;
let submittedKey = '';

try {
  globalThis.fetch = async (address, options) => {
    if (typeof address === 'string' && address.startsWith('/api/')) {
      if (address === '/api/posts' && options?.method === 'POST') {
        assert.equal(options.body.has('photo'), false, 'A requisição à aplicação deve conter apenas os dados e a chave do envio');
        submittedKey = options.body.get('upload_key');
      }
      return originalFetch(instance.origin + address, {
        ...options, headers: { ...options.headers, Cookie: session },
      });
    }
    const url = new URL(address);
    if (url.origin !== storageOrigin) return originalFetch(address, options);
    const route = url.pathname.replace(/^\/storage\/v1/, '');
    if (route.startsWith(signPath) && options.method === 'PUT') {
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers.apikey, undefined, 'O navegador não deve receber a chave administrativa');
      assert.equal(options.headers['Content-Type'], 'image/png');
      assert.equal(options.headers['x-upsert'], 'false');
      const key = route.slice(signPath.length);
      assert.equal(url.searchParams.get('token'), signatures.get(key));
      assert.equal(objects.has(key), false);
      const data = new Uint8Array(await options.body.arrayBuffer());
      signedBytes = data.byteLength;
      objects.set(key, data);
      return Response.json({ Key: bucket + '/' + key });
    }

    assert.equal(options.headers.apikey, secret);
    if (route === `/bucket/${bucket}`) {
      return Response.json({ public: false, file_size_limit: 10485760, allowed_mime_types: ['image/jpeg', 'image/png'] });
    }
    if (route.startsWith(signPath) && options.method === 'POST') {
      const token = crypto.randomUUID();
      signatures.set(route.slice(signPath.length), token);
      return Response.json({ url: route + '?token=' + token });
    }
    if (route.startsWith(authenticatedPath)) {
      const data = objects.get(route.slice(authenticatedPath.length));
      if (!data) return new Response(null, { status: 404 });
      const chunkSize = 64 * 1024;
      let offset = 0;
      return new Response(new ReadableStream({ pull(controller) {
        if (offset === data.length) return controller.close();
        controller.enqueue(data.subarray(offset, offset + chunkSize));
        offset = Math.min(offset + chunkSize, data.length);
      } }), { headers: { 'Content-Length': String(data.length) } });
    }
    if (route.startsWith(objectPath) && options.method === 'POST') {
      objects.set(route.slice(objectPath.length), new Uint8Array(options.body));
      return Response.json({ Key: route.slice('/object/'.length) });
    }
    if (route === `/object/${bucket}` && options.method === 'DELETE') {
      if (!canDelete) return Response.json({}, { status: 503 });
      for (const key of JSON.parse(options.body).prefixes) objects.delete(key);
      return Response.json([]);
    }
    assert.fail(`Rota inesperada do Storage de teste: ${route}`);
  };

  instance = await createTestServer(directory, {
    SUPABASE_URL: storageOrigin, SUPABASE_STORAGE_BUCKET: bucket, SUPABASE_SECRET_KEY: secret,
  });
  const { origin, storage } = instance;
  async function register(email) {
    const response = await fetch(origin + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, birth: '2000-01-01', password: 'TesteUpload75', confirm: 'TesteUpload75' }),
    });
    assert.equal(response.status, 200);
    const { user } = await response.json();
    return { user, cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const owner = await register('upload-owner@example.invalid');
  const secondAccount = await register('upload-second@example.invalid');
  session = owner.cookie;

  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../lib/client.ts', import.meta.url))], bundle: true, write: false, format: 'esm',
  });
  const { sendPhotoForm } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  const width = 1500;
  const height = 1200;
  const photo = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).png().toBuffer();
  assert.ok(photo.length > 4.5 * 1024 * 1024 && photo.length < 10 * 1024 * 1024);
  const form = new FormData();
  form.set('title', 'Avistamento com foto grande');
  form.set('meeting_location', 'Localidade de teste');
  form.set('observed_at', new Date().toISOString());
  form.set('client_id', crypto.randomUUID());
  form.set('species_ids', JSON.stringify(['onca']));
  form.set('photo', new File([photo], 'avistamento.png', { type: 'image/png' }));
  const { id } = await sendPhotoForm('posts', form);
  assert.equal(signedBytes, photo.length);
  assert.ok(submittedKey.startsWith(`temporary/${owner.user.id}/`));

  const { image } = await storage.db.prepare('SELECT image FROM posts WHERE id=$1 AND author_id=$2').bind(id, owner.user.id).first();
  const publishedObjectKey = image.slice('/api/media/'.length);
  assert.deepEqual(Buffer.from(objects.get(publishedObjectKey)), photo);
  const published = await fetch(origin + image);
  assert.equal(published.status, 200);
  assert.equal(published.headers.get('cache-control'), 'no-store');
  assert.equal(published.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await published.arrayBuffer()), photo);
  assert.equal((await fetch(origin + '/api/media/' + submittedKey)).status, 404);

  const attemptedReuse = new FormData();
  for (const [key, value] of form) attemptedReuse.set(key, value);
  attemptedReuse.set('client_id', crypto.randomUUID());
  const denied = await fetch(origin + '/api/posts', {
    method: 'POST', headers: { Cookie: secondAccount.cookie }, body: attemptedReuse,
  });
  assert.equal(denied.status, 403);

  canDelete = false;
  const deleted = await fetch(origin + '/api/posts/' + id, { method: 'DELETE', headers: { Cookie: session } });
  assert.equal(deleted.status, 200);
  assert.ok(objects.has(publishedObjectKey));
  assert.equal((await fetch(origin + image)).status, 404, 'O acesso deve cessar mesmo se o Storage estiver indisponível');
  await storage.db.prepare('UPDATE media_deletion_queue SET retry_at=now()').run();
  canDelete = true;
  assert.equal(await storage.photos.flushDeletions(), 1);
  assert.equal(objects.has(publishedObjectKey), false);
  console.log(`Navegação HTTP, PostgreSQL e cliente verificados com ${photo.length} bytes; Supabase Storage simulado neste teste.`);
} finally {
  globalThis.fetch = originalFetch;
  await instance?.close();
  await rm(directory, { recursive: true, force: true });
}
