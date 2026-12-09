import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { openDatabase } from '../server/database.mjs';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Configure TEST_DATABASE_URL e execute npm run vercel-build antes deste teste.');
const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const rewrite = config.rewrites.find(rule => rule.destination.startsWith('/api/dispatch?'));
assert.ok(rewrite);
const { createVercelHandler } = await import('../api/dispatch.mjs');
const schema = 'extinction1_test_' + crypto.randomUUID().replaceAll('-', '');
const bucket = 'extinction1-media-test';
const storageOrigin = 'https://extinction1-vercel-test.example.invalid';
const secret = 'sb_secret_' + crypto.randomUUID();
const environment = {
  NODE_ENV: 'production', DATABASE_URL: databaseUrl, DATABASE_SCHEMA: schema,
  DATABASE_SSL_CA_FILE: process.env.TEST_DATABASE_SSL_CA_FILE,
  SUPABASE_URL: storageOrigin, SUPABASE_SECRET_KEY: secret, SUPABASE_STORAGE_BUCKET: bucket,
};
const nativeFetch = globalThis.fetch;
const firstChunk = new Uint8Array(64 * 1024).fill(123);
const remainder = new Uint8Array(5 * 1024 * 1024).fill(87);
const mediaKey = 'photos/vercel-test/stream.jpg';
let produceRemainder;

globalThis.fetch = async (address, options) => {
  const url = new URL(address);
  if (url.origin !== storageOrigin) return nativeFetch(address, options);
  assert.equal(options.headers.apikey, secret);
  if (url.pathname === `/storage/v1/bucket/${bucket}`) {
    return Response.json({ public: false, file_size_limit: 10485760, allowed_mime_types: ['image/jpeg', 'image/png'] });
  }
  assert.equal(url.pathname, `/storage/v1/object/authenticated/${bucket}/${mediaKey}`);
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(firstChunk);
    produceRemainder = () => {
      controller.enqueue(remainder);
      controller.close();
    };
  } });
  return new Response(stream, { headers: { 'Content-Type': 'image/jpeg' } });
};

const server = createServer(createVercelHandler({
  ...environment, DATABASE_URL: undefined, POSTGRES_URL: databaseUrl,
}));
server.listen(0, '127.0.0.1');
let connection;
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const rewritten = (pathname, query = '') => origin + rewrite.destination.replace(':path', encodeURIComponent(pathname)) + query;
  const health = await fetch(rewritten('health'));
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(origin + '/api/health')).status, 200);

  const registered = await fetch(rewritten('auth/register'), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin.replace('http:', 'https:') },
    body: JSON.stringify({ name: 'Pessoa do teste Vercel', email: 'vercel@example.invalid', birth: '2000-01-01',
      password: 'TesteVercel75', confirm: 'TesteVercel75' }),
  });
  assert.equal(registered.status, 200);
  const cookie = registered.headers.get('set-cookie');
  assert.match(cookie, /; HttpOnly\b/);
  assert.match(cookie, /; Secure\b/);
  assert.match(cookie, /; SameSite=Lax\b/);
  const me = await fetch(rewritten('me'), { headers: { Cookie: cookie.split(';')[0] } });
  assert.equal((await me.json()).user.email, 'vercel@example.invalid');
  assert.equal((await fetch(rewritten('rota-inexistente'))).status, 404);

  connection = await openDatabase(environment, { applyMigrations: false });
  const { user } = await registered.json();
  await connection.db.prepare(`INSERT INTO posts (id, author_id, title, image, observed_at, created_at, client_id)
    VALUES ('vercel-stream-test', $1, 'Teste streaming', $2, now(), now(), 'vercel-stream-test')`)
    .bind(user.id, '/api/media/' + mediaKey).run();
  const streamed = await fetch(rewritten('media/' + mediaKey), { signal: AbortSignal.timeout(5000) });
  assert.equal(streamed.status, 200);
  assert.equal(streamed.headers.get('cache-control'), 'no-store');
  assert.equal(streamed.headers.get('content-type'), 'image/jpeg');
  const reader = streamed.body.getReader();
  const initial = await reader.read();
  assert.ok(initial.value.length);
  assert.ok(initial.value.every(byte => byte === 123));
  produceRemainder();
  let total = initial.value.length;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
  }
  assert.equal(total, firstChunk.length + remainder.length);
  console.log('Função Vercel local verificada com reescrita de rota, sessão Secure e streaming HTTP de mais de 5 MiB.');
} finally {
  globalThis.fetch = nativeFetch;
  server.close();
  server.closeAllConnections();
  connection ??= await openDatabase(environment, { applyMigrations: false });
  try { await connection.db.prepare(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).run(); }
  finally { await connection.close(); }
}
