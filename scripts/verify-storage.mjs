import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openStorage } from '../server/storage.mjs';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Configure TEST_DATABASE_URL com um PostgreSQL de testes.');
const directory = await mkdtemp(path.join(tmpdir(), 'extinction-storage-test-'));
const schema = 'extinction1_test_' + crypto.randomUUID().replaceAll('-', '');
const env = { DATABASE_URL: databaseUrl, DATABASE_SCHEMA: schema, DATABASE_SSL_CA_FILE: process.env.TEST_DATABASE_SSL_CA_FILE };
const author = 'storage-test-user';
const post = 'storage-test-post';
const image = 'photos/' + author + '/' + post + '.jpg';
const avatar = 'avatars/' + author + '/avatar.jpg';
const bytes = new Uint8Array([255, 216, 255, 0]).buffer;
const fetchOriginal = globalThis.fetch;
let storage;

try {
  storage = await openStorage(directory, env);
  const { db, photos } = storage;
  await db.prepare('INSERT INTO users(id,name,email,birth,password,avatar,created_at) VALUES($1,$2,$3,$4,$5,$6,now())')
    .bind(author, 'Pessoa de teste', 'storage-test@example.invalid', '2000-01-01', 'fixture', '/api/media/' + avatar).run();
  await db.prepare('INSERT INTO posts(id,author_id,title,image,observed_at,created_at,client_id) VALUES($1,$2,$3,$4,now(),now(),$1)')
    .bind(post, author, 'Avistamento de teste', '/api/media/' + image).run();
  await photos.put(image, bytes);
  await photos.put(avatar, bytes);
  assert.deepEqual((await photos.get(image)).body, bytes);
  await assert.rejects(photos.get(image, 3), { status: 413 });

  await db.prepare('INSERT INTO media_deletion_queue(object_key) VALUES($1)').bind(image).run();
  assert.equal(await photos.flushDeletions(), 1);
  assert.ok(await photos.get(image));
  await db.prepare("UPDATE users SET avatar='' WHERE id=$1").bind(author).run();
  await db.prepare('DELETE FROM users WHERE id=$1').bind(author).run();
  assert.equal(await photos.flushDeletions(), 2);
  assert.equal(await photos.get(image), null);
  assert.equal(await photos.get(avatar), null);

  const { results: events } = await db.prepare('SELECT event_kind, event_count FROM account_events ORDER BY event_kind').all();
  assert.deepEqual(events, [{ event_kind: 'created', event_count: '1' }, { event_kind: 'deleted', event_count: '1' }]);
  const { results: postEvents } = await db.prepare('SELECT event_kind, event_count FROM operation_events ORDER BY event_kind').all();
  assert.deepEqual(postEvents, [{ event_kind: 'posts.delete', event_count: '1' }, { event_kind: 'posts.insert', event_count: '1' }]);
  assert.equal((await db.prepare(`SELECT count(*)::integer AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname=current_schema() AND c.relkind='r' AND NOT c.relrowsecurity`).first()).count, 0);
  await storage.close();
  storage = undefined;

  const bucket = 'extinction1-media-test';
  const origin = 'https://storage-test.example.invalid';
  const base = '/storage/v1';
  const imagePath = `/${bucket}/${image}`;
  const staging = 'temporary/' + author + '/' + crypto.randomUUID() + '.jpg';
  const stagingPath = `/${bucket}/${staging}`;
  const mockSecret = 'sb_secret_' + crypto.randomUUID();
  let bucketCreated = false;
  let deleteAvailable = false;
  let existingObject = false;
  let lastDeleted;
  let downloadStream;
  globalThis.fetch = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, origin);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.apikey, mockSecret);
    assert.equal(options.headers.Authorization, undefined);
    const endpoint = url.pathname.slice(base.length);
    if (endpoint === `/bucket/${bucket}`) {
      return bucketCreated ? Response.json({ public: false, file_size_limit: 10485760, allowed_mime_types: ['image/png', 'image/jpeg'] })
        : Response.json({ statusCode: '404' }, { status: 400 });
    }
    if (endpoint === '/bucket' && options.method === 'POST') {
      assert.deepEqual(JSON.parse(options.body), {
        id: bucket, name: bucket, public: false, file_size_limit: 10485760, allowed_mime_types: ['image/jpeg', 'image/png'],
      });
      bucketCreated = true;
      return Response.json({ name: bucket });
    }
    if (endpoint === '/object' + imagePath && options.method === 'POST') {
      assert.equal(options.headers['x-upsert'], 'false');
      assert.equal(options.headers['Content-Type'], 'image/jpeg');
      assert.deepEqual(options.body, bytes);
      existingObject = true;
      return Response.json({ Key: imagePath });
    }
    if (endpoint === '/object/authenticated' + imagePath) {
      return existingObject ? new Response(downloadStream || bytes) : new Response(null, { status: 404 });
    }
    if (endpoint === '/object/upload/sign' + stagingPath && options.method === 'POST') {
      assert.equal(options.headers['x-upsert'], undefined);
      return Response.json({ url: endpoint + '?token=test-upload-token' });
    }
    if (endpoint === `/object/${bucket}` && options.method === 'DELETE') {
      if (!deleteAvailable) return Response.json({}, { status: 503 });
      lastDeleted = JSON.parse(options.body).prefixes;
      existingObject = false;
      return Response.json([]);
    }
    assert.fail(`Chamada inesperada do adaptador de mídia: ${endpoint}`);
  };

  storage = await openStorage(directory, { ...env, NODE_ENV: 'production', SUPABASE_URL: origin,
    SUPABASE_STORAGE_BUCKET: bucket, SUPABASE_SECRET_KEY: mockSecret });
  const remote = storage.photos;
  assert.equal(await remote.get(image), null);
  await remote.put(image, bytes);
  assert.deepEqual((await remote.get(image)).body, bytes);
  downloadStream = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array([1, 2]));
    controller.enqueue(new Uint8Array([3, 4]));
    controller.close();
  } });
  await assert.rejects(remote.get(image, 3), { status: 413 });
  downloadStream = undefined;
  assert.deepEqual(await new Response((await remote.open(image)).body).arrayBuffer(), bytes);
  assert.equal(await remote.createUploadUrl(staging), origin + base + '/object/upload/sign' + stagingPath + '?token=test-upload-token');
  await storage.db.prepare("INSERT INTO upload_tickets(object_key, purpose, expires_at) VALUES($1,'post',now()-interval '1 minute')").bind(staging).run();
  await storage.db.prepare('INSERT INTO media_deletion_queue(object_key) VALUES($1)').bind(image).run();
  assert.equal(await remote.flushDeletions(), 0);
  const { results: retry } = await storage.db.prepare('SELECT object_key, attempts, retry_at > now() AS scheduled FROM media_deletion_queue ORDER BY object_key').all();
  assert.deepEqual(retry, [image, staging].map(object_key => ({ object_key, attempts: 1, scheduled: true })));
  assert.equal(await storage.db.prepare('SELECT object_key FROM upload_tickets').first(), null);
  assert.ok(await remote.get(image));
  await storage.db.prepare('UPDATE media_deletion_queue SET retry_at=now()').run();
  deleteAvailable = true;
  assert.equal(await remote.flushDeletions(), 2);
  assert.deepEqual(lastDeleted.sort(), [image, staging]);
  assert.equal(await remote.get(image), null);
  assert.equal(await storage.db.prepare('SELECT object_key FROM media_deletion_queue').first(), null);
  console.log('PostgreSQL, auditoria, acesso privado, mídia local e contrato HTTP do Storage verificados.');
} finally {
  globalThis.fetch = fetchOriginal;
  if (storage) {
    try { await storage.db.prepare(`DROP SCHEMA "${schema}" CASCADE`).run(); }
    finally { await storage.close(); }
  }
  await rm(directory, { recursive: true, force: true });
}
