import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTestServer } from './test-server.mjs';

const directory = await mkdtemp(path.join(os.tmpdir(), 'extinction-recovery-'));
const delivered = [];
const secret = crypto.randomUUID();
const mailbox = createServer(async (req, res) => {
    if (req.headers.authorization !== 'Bearer ' + secret) {
        res.writeHead(401).end();
        return;
    }
    const chunks = [];
    for await (const bytes of req) chunks.push(bytes);
    delivered.push(JSON.parse(Buffer.concat(chunks)));
    res.writeHead(204).end();
});
await new Promise((resolve, reject) => mailbox.once('error', reject).listen(0, '127.0.0.1', resolve));
let instance;
try {
    instance = await createTestServer(directory, {
        EMAIL_ENDPOINT: 'http://127.0.0.1:' + mailbox.address().port,
        EMAIL_TOKEN: secret,
    });
    const { origin } = instance;
    function call(endpoint, input, cookie) {
        return fetch(origin + '/api/' + endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
            body: JSON.stringify(input),
        });
    }
    const email = 'recuperacao@example.invalid';
    const initial = 'ContaInicial45';
    const changed = 'ContaRecuperada59';
    const registered = await call('auth/register', {
        name: 'Conta recuperação', email, birth: '2000-08-18', password: initial, confirm: initial,
    });
    assert.equal(registered.status, 200);
    const session = registered.headers.get('set-cookie').split(';')[0];
    const missing = await call('auth/recover', { email: 'inexistente@example.invalid' });
    const known = await call('auth/recover', { email });
    assert.equal(known.status, 200);
    assert.deepEqual(await missing.json(), await known.json());
    assert.equal((await call('auth/recover', { email })).status, 200);
    assert.equal(delivered.length, 2);
    assert.equal(delivered[1].email, email);
    assert.equal(new URL(delivered[1].link).origin, origin);
    const token = (index) => new URL(delivered[index].link).searchParams.get('reset');
    const reset = (value) => call('auth/reset', { token: value, password: changed, confirm: changed });

    assert.equal((await reset(token(0))).status, 400, 'Solicitação nova invalida a anterior');
    const concurrent = await Promise.all([reset(token(1)), reset(token(1))]);
    assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 400]);
    assert.equal((await reset(token(1))).status, 400, 'Token usado não pode ser reutilizado');
    const former = await fetch(origin + '/api/me', { headers: { Cookie: session } });
    assert.equal((await former.json()).user, null, 'Sessão anterior deve ser invalidada');
    assert.equal((await call('auth/login', { email, password: initial })).status, 401);
    assert.equal((await call('auth/login', { email, password: changed })).status, 200);
    const failures = await Promise.all(Array.from({ length: 6 }, () =>
        call('auth/login', { email, password: initial })));
    assert.deepEqual(failures.map(response => response.status).sort(), [401, 401, 401, 401, 429, 429]);
    assert.equal((await call('auth/login', { email, password: changed })).status, 429);
    console.log('Recuperação local: webhook autenticado, resposta genérica, uso único concorrente e revogação de sessão verificados.');
} finally {
    await instance?.close();
    await new Promise(resolve => mailbox.close(resolve));
    await rm(directory, { recursive: true, force: true });
}
