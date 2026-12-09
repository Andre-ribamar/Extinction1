import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const manifest = JSON.parse(await fs.readFile('public/manifest.webmanifest', 'utf8'));
const id = manifest.id.slice(1);
assert.equal(manifest.start_url, '/');
assert.equal(manifest.scope, '/');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.prefer_related_applications, false);
for (const icon of manifest.icons) {
  const image = await fs.readFile('public' + icon.src);
  assert.equal(image.subarray(1, 4).toString(), 'PNG');
  const size = Number(icon.sizes.split('x')[0]);
  assert.equal(image.readUInt32BE(16), size);
  assert.equal(image.readUInt32BE(20), size);
}
assert.ok(manifest.icons.some(i => i.sizes === '192x192'));
assert.ok(manifest.icons.some(i => i.sizes === '512x512'));
const handlers = new Map();
const stores = new Map();
const keyOf = request => typeof request === 'string' ? new URL(request, 'https://bioelo.test').href : request.url;
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return { async put(key, value) { store.set(keyOf(key), value); }, async match(key) { return store.get(keyOf(key)); } };
  },
  async keys() { return [...stores.keys()]; },
  async delete(key) { return stores.delete(key); },
};
let offline = false;
let loginRedirect = false;
let claimed = false;
function response(text, redirected = false) {
  const value = new Response(text);
  Object.defineProperty(value, 'type', { value: 'basic' });
  Object.defineProperty(value, 'redirected', { value: redirected });
  value.clone = () => response(text, redirected);
  return value;
}
const fetch = async request => { if (offline) throw new Error('offline'); return response('shell:' + keyOf(request), loginRedirect); };
const code = await fs.readFile('dist/client/sw.js', 'utf8');
assert.ok(!code.includes('const BUILD_ASSETS = [];'));
vm.runInNewContext(code, { self: { location: { origin: 'https://bioelo.test' }, addEventListener: (name, fn) => handlers.set(name, fn), skipWaiting: async () => {}, clients: { claim: async () => { claimed = true; } } }, caches, fetch, Request, Response, URL });
async function run(name, request) {
  const tasks = [];
  let result;
  handlers.get(name)({ request, waitUntil: p => tasks.push(p), respondWith: p => { result = p; } });
  const output = result ? await result : undefined;
  await Promise.all(tasks);
  return output;
}
await run('install');
const current = [...stores.keys()][0];
assert.ok(current.startsWith(id + '-'));
assert.ok(stores.get(current).size > 15);
const old = id + '-old';
const other = 'another-app-v1';
stores.set(old, new Map()); stores.set(other, new Map());
await run('activate');
assert.equal(stores.has(old), false); assert.equal(stores.has(other), true); assert.equal(claimed, true);
const request = (pathname, values = {}) => ({ url: 'https://bioelo.test' + pathname, method: 'GET', mode: 'cors', destination: '', ...values });
for (const url of ['/api/me', '/api/feed', '/api/media/photos/private.jpg', '/signin-with-chatgpt', '/signout-with-chatgpt', '/callback']) {
  assert.equal(await run('fetch', request(url, { destination: 'image' })), undefined);
}
assert.equal(await run('fetch', request('/', { method: 'POST' })), undefined);
assert.equal(await run('fetch', { ...request('/'), url: 'https://other.test/' }), undefined);
offline = true;
const page = await run('fetch', request('/?t=campo', { mode: 'navigate' }));
assert.ok((await page.text()).startsWith('shell:'));
const image = await run('fetch', request('/species/guara.jpg', { destination: 'image' }));
assert.equal(image.status, 200);
offline = false; loginRedirect = true;
await run('fetch', request('/?t=perfil', { mode: 'navigate' }));
assert.equal(stores.get(current).get('https://bioelo.test/').redirected, false);
console.log(JSON.stringify({ ok: true, app: manifest.name, verified: ['manifesto e ícones', 'janela própria', 'cache da aplicação e fotos', 'rascunhos acessíveis offline', 'API privada fora do cache', 'login fora do cache', 'atualização isolada'] }));
