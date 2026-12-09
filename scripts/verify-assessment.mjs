import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { indexedDB } from 'fake-indexeddb';
import { createTestServer } from './test-server.mjs';
import { decideSpecies } from '../lib/image-inference.ts';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'extinction1-avaliacao-'));
const { origin, storage, close } = await createTestServer(path.join(temp, 'app'));
const db = storage.db;
const originalFetch = globalThis.fetch.bind(globalThis);
const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
const photoPaths = ['onca-vinculo.jpg', 'onca-pendente.jpg'];
const files = await Promise.all(photoPaths.map(name => fs.readFile('demonstracao/fotos/' + name)));
const photos = files.map((bytes, i) => new File([bytes], photoPaths[i], { type: 'image/jpeg' }));
const datetime = new Date().toISOString();
const password = 'TesteAcademico47';
const label = 'jaguar, panther, Panthera onca, Felis onca';
const hash = value => createHash('sha256').update(value).digest('hex');
const evidence = [];
const outputPath = process.env.EXTINCTION_EVIDENCE_PATH || 'docs/evidencias-avaliacao.json';
let a;
let b;
let completed = false;

async function request(endpoint, { method = 'GET', account, data } = {}) {
    const headers = {};
    if (account) headers.Cookie = account.cookie;
    if (data && !(data instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await originalFetch(origin + '/api/' + endpoint, {
        method,
        headers,
        body: data instanceof FormData || data == null ? data : JSON.stringify(data),
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie') };
}

async function register(suffix) {
    const email = 'avaliacao-' + suffix + '@example.test';
    const result = await request('auth/register', { method: 'POST',
        data: { name: 'Observador ' + suffix, birth: '2001-06-17', email, password, confirm: password } });
    assert.equal(result.status, 200);
    return { id: result.data.user.id, email, cookie: result.cookie.split(';', 1)[0] };
}

function postForm(test, options = {}) {
    const values = {
        title: test + ' | Foto de verificação',
        observed_at: datetime,
        client_id: test + '-demo-0001',
        meeting_location: options.location ?? '',
        species_ids: JSON.stringify(options.species ?? ['onca']),
    };
    const form = new FormData();
    for (const [name, value] of Object.entries(values)) form.set(name, value);
    form.set('photo', options.photo ?? photos[0]);
    return form;
}

async function row(id) {
    return db.prepare(`SELECT p.id, p.author_id, p.image, p.meeting_location, p.map_point, p.image_inference, p.validated_by,
        ARRAY(SELECT species_id FROM post_species WHERE post_id=p.id ORDER BY species_id) species_ids
        FROM posts p WHERE p.id=$1`).bind(id).first();
}

async function count(account, prefix = '%') {
    const reply = await db.prepare('SELECT COUNT(*)::int AS n FROM posts WHERE author_id=$1 AND client_id LIKE $2')
        .bind(account.id, prefix).first();
    return reply.n;
}

try {
    const health = await request('health');
    assert.equal(health.data.version, version);
    const { server_version } = await db.prepare('SHOW server_version').first();
    a = await register('a');
    b = await register('b');

    const before = await count(a);
    const posted = await request('posts', { method: 'POST', account: a, data: postForm('T01') });
    assert.equal(posted.status, 201);
    const first = await row(posted.data.id);
    assert.equal(first.meeting_location, null);
    assert.equal(first.map_point, null);
    const media = await originalFetch(origin + first.image);
    assert.equal(media.status, 200);
    const savedHash = hash(Buffer.from(await media.arrayBuffer()));
    assert.equal(savedHash, hash(files[0]));
    assert.ok((await request('feed')).data.posts.some(post => post.id === first.id));
    assert.equal(await count(a), before + 1);
    evidence.push({ test: 'T01', http: posted.status, before, after: before+1, id: first.id,
        location: first.meeting_location, point: first.map_point, mediaHttp: media.status, mediaSha256: savedHash,
        feedHasSameId: true, species: first.species_ids });

    const badPhoto = new File([Buffer.from('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b', 'hex')],
        'formato-recusado.gif', { type: 'image/gif' });
    const bad = await request('posts', { method: 'POST', account: a, data: postForm('T02', { photo: badPhoto }) });
    assert.equal(bad.status, 400);
    assert.equal(await count(a), before + 1);
    const invalidRows = await count(a,'T02-%');
    assert.equal(invalidRows, 0);
    evidence.push({ test: 'T02', http: bad.status, message: bad.data.error, before: before+1, after: await count(a), invalidRows });

    const located = await request('posts', { method: 'POST', account: a,
        data: postForm('T03', { location: '  Parque da Cidade, Brasília  ' }) });
    assert.equal(located.status, 201);
    const place = await row(located.data.id);
    assert.equal(place.meeting_location, 'Parque da Cidade, Brasília');
    assert.equal(place.map_point, null);
    const capped = await request('posts', { method: 'POST', account: a, data: postForm('T03-limite', { location: 'A'.repeat(201) }) });
    assert.equal(capped.status, 201);
    const storedLength = (await row(capped.data.id)).meeting_location.length;
    assert.equal(storedLength, 200);
    evidence.push({ test: 'T03', http: located.status, id: place.id, location: place.meeting_location, point: place.map_point,
        emptyCase: first.meeting_location, submittedLength: 201, storedLength });

    const denied = await request('posts/' + place.id, { method: 'PATCH', account: b,
        data: { title: 'Novo título de teste', description: '', meeting_location: 'Outro local' } });
    assert.equal(denied.status, 403);
    const unchanged = (await row(place.id)).meeting_location;
    assert.equal(unchanged, place.meeting_location);
    evidence.push({ test: 'T04', http: denied.status, message: denied.data.error, id: place.id,
        before: place.meeting_location, after: unchanged });

    for (const [test, photoIndex, expectedStatus, expectedSpecies, expectedReason] of [
        ['T05', 0, 'linked', ['onca'], null],
        ['T06', 1, 'pending', [], 'low_score'],
    ]) {
        const start = performance.now();
        const result = await request('posts', { method: 'POST', account: a,
            data: postForm(test, { photo: photos[photoIndex], species: [] }) });
        const elapsed = Math.round(performance.now() - start);
        assert.equal(result.status, 201);
        const persisted = await row(result.data.id);
        const details = await request('posts/' + persisted.id);
        assert.equal(details.status, 200);
        assert.deepEqual(persisted.image_inference, result.data.image_inference);
        assert.deepEqual(persisted.image_inference, details.data.post.image_inference);
        assert.equal(persisted.image_inference.label, label);
        assert.equal(persisted.image_inference.status, expectedStatus);
        assert.equal(persisted.image_inference.reason, expectedReason);
        assert.deepEqual(persisted.species_ids, expectedSpecies);
        assert.equal(persisted.validated_by, null);
        const elapsedType = 'Tempo total HTTP desta execução em milissegundos';
        evidence.push({ test, http: result.status, id: persisted.id, source: photoPaths[photoIndex], elapsed, elapsedType,
            sha256: hash(files[photoIndex]), inference: persisted.image_inference, species: persisted.species_ids,
            validatedBy: persisted.validated_by, mediaPath: persisted.image, detailsHttp: details.status });
    }
    assert.equal(decideSpecies(label, 0.7).status, 'linked');
    assert.equal(decideSpecies(label, 0.69).status, 'pending');

    const clientPath = path.join(temp, 'client.mjs');
    await build({entryPoints:['lib/client.ts'], bundle:true, platform:'browser', format:'esm', outfile:clientPath});
    globalThis.indexedDB = indexedDB;
    const client = await import(pathToFileURL(clientPath).href);

    function draft(id) {
        return { id, owner:a.id, photo:photos[0], created_at:datetime,
            values: { title:'Teste de fila '+id, description:'', observed_at:datetime,
                meeting_location:'', species_ids:'["onca"]' } };
    }
    let interruptConfirmation = false;
    globalThis.fetch = async (url, options) => {
        const headers = new Headers(options?.headers);
        headers.set('Cookie', a.cookie);
        const response = await originalFetch(new URL(url, origin), {...options, headers});
        if (interruptConfirmation) {
            interruptConfirmation = false;
            assert.equal(response.status, 201);
            await response.arrayBuffer();
            throw new Error('Queda simulada após gravação e antes da confirmação');
        }
        return response;
    };

    await client.saveDraft(draft('aval-t07-0001'));
    const savedOne = await client.drafts(a.id);
    assert.equal(savedOne.length, 1);
    assert.equal(hash(Buffer.from(await savedOne[0].photo.arrayBuffer())), savedHash);
    const offlineBefore = await count(a, 'aval-t07-%');
    assert.equal(offlineBefore, 0);
    assert.equal(await client.syncDrafts(a), 1);
    const afterOne = await count(a, 'aval-t07-%');
    const queueAfterOne = (await client.drafts(a.id)).length;
    assert.equal(afterOne, 1);
    assert.equal(queueAfterOne, 0);
    evidence.push({ test:'T07', beforeQueue:savedOne.length, beforeDb:offlineBefore, afterQueue:queueAfterOne,
        afterDb:afterOne, photoIntact:true });

    for (let i=1; i<=100; i++) {
        await client.saveDraft(draft('aval-t08-' + String(i).padStart(4,'0')));
    }
    const beforeQueue = (await client.drafts(a.id)).length;
    assert.equal(beforeQueue, 100);
    assert.equal((await client.drafts(b.id)).length, 0);
    await assert.rejects(client.saveDraft(draft('aval-t08-0101')), /limite de 100/);
    interruptConfirmation = true;
    assert.equal(await client.syncDrafts(a), 0);
    const interruptedQueue = (await client.drafts(a.id)).length;
    const interruptedDb = await count(a, 'aval-t08-%');
    assert.equal(interruptedQueue, 100);
    assert.equal(interruptedDb, 1);
    const synchronized = await client.syncDrafts(a);
    const afterQueue = (await client.drafts(a.id)).length;
    const afterDb = await count(a, 'aval-t08-%');
    assert.equal(synchronized, 100);
    assert.equal(afterDb, 100);
    assert.equal(afterQueue, 0);
    const distinct = await db.prepare('SELECT COUNT(DISTINCT client_id)::int n FROM posts WHERE author_id=$1 AND client_id LIKE $2')
        .bind(a.id, 'aval-t08-%').first();
    assert.equal(distinct.n, 100);
    evidence.push({test:'T08', beforeQueue, rejected101st:true, otherAccountQueue:0, interruptedQueue, interruptedDb,
        afterQueue, afterDb, distinct:distinct.n });

    const login = await request('auth/login', { method:'POST', data:{ email:b.email, password } });
    assert.equal(login.status, 200);
    assert.ok(/; HttpOnly(?:;|$)/i.test(login.cookie));
    assert.ok(/; SameSite=Lax(?:;|$)/i.test(login.cookie));
    const stored = await db.prepare('SELECT password FROM users WHERE id=$1').bind(b.id).first();
    assert.ok(stored.password.startsWith('$2') && stored.password !== password);
    assert.ok(!('password' in login.data.user));
    const authenticated = {...b, cookie:login.cookie.split(';',1)[0]};
    const profile = await request('me', { account:authenticated });
    assert.equal(profile.data.user.id, b.id);
    const normalWrite = await request('posts',{method:'POST', account:authenticated, data:postForm('T09')});
    assert.equal(normalWrite.status,201);
    assert.equal((await row(normalWrite.data.id)).author_id,b.id);
    evidence.push({test:'T09', loginHttp:login.status, meHttp:profile.status, writeHttp:normalWrite.status, hashBcrypt:true,
        plainPasswordInJson:false, httpOnly:true, sameSite:'Lax', linkedToAuthenticatedAccount:true });

    const anonymous = await request('posts',{method:'POST',data:postForm('T10')});
    assert.equal(anonymous.status,401);
    const nonexistent = await db.prepare("SELECT COUNT(*)::int n FROM posts WHERE client_id LIKE 'T10-%'").first();
    assert.equal(nonexistent.n,0);
    evidence.push({test:'T10',http:anonymous.status,message:anonymous.data.error,databaseRows:nonexistent.n});
    await fs.writeFile(outputPath,
        JSON.stringify({version,node:process.version,server_version,boundary:{score70:'linked',score69:'pending'},evidence},null,2)+'\n');
    completed = true;
    console.log(JSON.stringify({version, passed:evidence.map(item=>item.test), server_version, evidence:outputPath}));
} finally {
    globalThis.fetch = originalFetch;
    try {
        await close(completed ? async reopened => {
            const saved = await reopened.prepare("SELECT COUNT(*)::int n FROM posts WHERE author_id=$1 AND client_id LIKE 'aval-t08-%'").bind(a.id).first();
            assert.equal(saved.n, 100);
        } : undefined);
    } finally {
        await fs.rm(temp,{force:true,recursive:true});
    }
}
