import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createTestServer } from './test-server.mjs';

const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'bioelo-http-'));
const { close, origin, environment } = await createTestServer(temporary, { NODE_ENV: 'production' });
try {
  const home = await fetch(origin);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.ok(html.includes('lang="pt-BR"') && html.includes('manifest.webmanifest'));
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  assert.ok(assets.length >= 2);
  for (const asset of assets) {
    const response = await fetch(origin + asset);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('cache-control').includes('immutable'));
  }
  for (const pathname of ['/v/comunidade', '/v/atlas', '/v/expedicao', '/v/acervo', '/?t=campo']) assert.equal((await fetch(origin + pathname)).status, 200);
  for (const pathname of ['/pagina-inexistente', '/data/bioelo.sqlite', '/.env', '/package.json', '/server/migrations/0001_initial.sql']) assert.equal((await fetch(origin + pathname)).status, 404);
  const sw = await fetch(origin + '/sw.js');
  assert.equal(sw.headers.get('service-worker-allowed'), '/');
  assert.equal(sw.headers.get('cache-control'), 'no-cache');
  const health = await (await fetch(origin + '/api/health')).json();
  assert.equal(health.app, 'Extinction1');
  assert.equal((await fetch(origin + '/api/inexistente')).status, 404);
  const account = await fetch(origin + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-id': 'forged-header' }, body: JSON.stringify({ name: 'Conta do servidor', email: 'server@example.invalid', birth: '2000-01-10', password: 'Servidor1234', confirm: 'Servidor1234' }) });
  assert.equal(account.status, 200);
  assert.equal((await account.json()).user.role, 'COMUM', 'Um cadastro público não deve conceder administração.');
  const cookie = account.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(origin + '/api/admin', { headers: { Cookie: cookie } })).status, 403);
  const variables = Object.entries({ ...process.env, ...environment }).filter(([, value]) => value !== undefined);
  execFileSync(process.execPath, ['scripts/admin.mjs', 'server@example.invalid'], { env: Object.fromEntries(variables), stdio: 'pipe' });
  const me = await (await fetch(origin + '/api/me', { headers: { Cookie: cookie } })).json();
  assert.equal(me.user.role, 'ADMIN');
  console.log(JSON.stringify({ ok: true, verified: ['HTTP da distribuição compilada', 'arquivos e rotas das quatro áreas', 'cabeçalhos da PWA', 'arquivos internos protegidos', 'cadastro público sem privilégio automático', 'provisionamento administrativo por terminal'] }));
} finally {
  await close();
  await fs.rm(temporary, { recursive: true, force: true });
}

