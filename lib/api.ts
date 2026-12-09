import { inferSpecies } from './image-inference';
import type { ImageInference } from './catalog';
import { hash, compare } from 'bcryptjs';
import { rawDb, bucket, environment, type Query } from './store';
import { catalog, risks, type Person } from './catalog';
import { gameRoute } from './game';
import { legacyLocation, meetingLocationMaxLength } from './sighting-location';
import { recoveryEmailConfigured, sendRecoveryEmail } from './recovery-email';
import sharp from 'sharp';
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
class Problem extends Error {
    constructor(message: string, public status = 400) { super(message); }
}
function fail(message: string, status = 400): never { throw new Problem(message, status); }
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const str = (v: unknown, max = 255) => typeof v === 'string' ? v.trim().slice(0, max) : '';
function checkPassword(p: unknown) {
    if (typeof p !== 'string' || Array.from(p).length < 8 || Buffer.byteLength(p, 'utf8') > 72 || !/[a-zA-Z]/.test(p) || !/[0-9]/.test(p))
        fail('A senha deve ter pelo menos 8 caracteres, com letras e números, e ocupar até 72 bytes.');
    return p;
}
const sha = async (b: ArrayBuffer | string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? new TextEncoder().encode(b) : b))).map(v => v.toString(16).padStart(2, '0')).join('');
const b64 = (s: string) => btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const decode = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
function publicUser(u: Record<string, unknown>) { const { id, name, email, birth, bio, avatar, role, is_demo } = u; return { id, name, email, birth, bio, avatar, role, is_demo }; }
async function key() { const d = rawDb(); const v = await d.prepare('SELECT value FROM settings WHERE key=$1').bind('jwt_key').first<{
    value: string;
}>(); if (v)
    return v.value; const secret = Array.from(crypto.getRandomValues(new Uint8Array(48))).map(x => x.toString(16).padStart(2, '0')).join(''); await d.prepare('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT DO NOTHING').bind('jwt_key', secret).run(); return (await d.prepare('SELECT value FROM settings WHERE key=$1').bind('jwt_key').first<{
    value: string;
}>())!.value; }
async function hmac(input: string) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(await key()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); return { k, input: new TextEncoder().encode(input) }; }
async function token(u: Record<string, unknown>, remember = false) { const ttl = remember ? 30 * 86400 : 15 * 60; const body = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ sub: u.id, ver: u.session_version, exp: Math.floor(Date.now() / 1000) + ttl })); const { k, input } = await hmac(body); const sig = await crypto.subtle.sign('HMAC', k, input); return { value: body + '.' + b64(String.fromCharCode(...new Uint8Array(sig))), ttl }; }
async function user(req: Request, required = false): Promise<any> { const t = req.headers.get('Authorization')?.replace(/^Bearer\s+/, '') || req.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith('bioelo_session='))?.slice(15); let u = null; try {
    if (t) {
        const [a, b, c] = t.split('.');
        const { k, input } = await hmac(a + '.' + b);
        const valid = await crypto.subtle.verify('HMAC', k, Uint8Array.from(decode(c), x => x.charCodeAt(0)), input);
        const payload = JSON.parse(decode(b));
        if (valid && payload.exp > Date.now() / 1000)
            u = await rawDb().prepare('SELECT * FROM users WHERE id=$1 AND active=1 AND session_version=$2').bind(payload.sub, payload.ver).first();
    }
}
catch { } if (required && !u)
    fail('Entre na sua conta para continuar.', 401); return u; }
async function signed(req: Request, u: any, remember = false) { const t = await token(u, remember); return json({ user: publicUser(u) }, 200, { 'Set-Cookie': `bioelo_session=${t.value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${t.ttl}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}` }); }
function clearedSession(req: Request) {
    const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
    return json({ ok: true }, 200, { 'Set-Cookie': 'bioelo_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + secure });
}

async function readJson(req: Request): Promise<Record<string, any>> {
    const value = await req.json().catch(() => null);
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Envie um objeto JSON válido.');
    return value;
}

async function readForm(req: Request) {
    return req.formData().catch(() => fail('Envie um formulário de imagem válido.'));
}

const photoLimits = { post: 10 * 1024 * 1024, avatar: 5 * 1024 * 1024 };
type UploadPurpose = keyof typeof photoLimits;
const mediaPrefix = '/api/media/';
const ticketPattern = /^temporary\/[a-zA-Z0-9-]+\/[a-f0-9-]{36}\.(jpg|png)$/;

async function cleanupMedia() {
    try {
        await bucket().flushDeletions?.();
    } catch {
        console.warn('A remoção física de mídias será repetida na próxima manutenção.');
    }
}

async function storeMedia(key: string, data: ArrayBuffer, mime: string) {
    // A escrita remota pode terminar antes de uma falha de rede ou do processo.
    await rawDb().prepare(`INSERT INTO media_deletion_queue (object_key, retry_at)
        VALUES ($1, now() + interval '5 minutes') ON CONFLICT (object_key) DO NOTHING`).bind(key).run();
    await bucket().put(key, data, { httpMetadata: { contentType: mime } });
}

async function startUpload(data: Record<string, any>, accountId: string) {
    const purpose = data.purpose;
    if (purpose !== 'post' && purpose !== 'avatar') fail('Finalidade do envio inválida.');
    const max = photoLimits[purpose as UploadPurpose];
    if (!Number.isInteger(data.size) || data.size <= 0 || data.size > max)
        fail(`A foto deve ter até ${max / (1024 * 1024)} MB.`);
    if (!['image/jpeg', 'image/png'].includes(data.type)) fail('Envie uma imagem JPG ou PNG.');
    const photos = bucket();
    if (!photos.createUploadUrl) return json({ direct: false });

    await cleanupMedia();
    const key = 'temporary/' + accountId + '/' + uuid() + (data.type === 'image/png' ? '.png' : '.jpg');
    const d = rawDb();
    await d.batch([
        d.prepare("SELECT pg_advisory_xact_lock(hashtext('extinction1:upload:' || current_schema() || ':' || $1)::bigint)").bind(accountId),
        d.prepare(`INSERT INTO upload_tickets (object_key, owner_id, purpose, expires_at)
            SELECT $1, $2, $3, now() + interval '125 minutes'
            WHERE (SELECT count(*) FROM upload_tickets WHERE owner_id=$2 AND expires_at > now()) < 100`)
            .bind(key, accountId, purpose),
    ]);
    if (!await d.prepare('SELECT 1 FROM upload_tickets WHERE object_key=$1').bind(key).first())
        fail('Limite de envios temporários atingido. Aguarde antes de tentar novamente.', 429);
    const url = await photos.createUploadUrl(key);
    return json({ direct: true, key, url });
}

async function readPhoto(form: FormData, accountId: string, purpose: UploadPurpose) {
    const max = photoLimits[purpose];
    const key = str(form.get('upload_key'), 160);
    let data: ArrayBuffer | undefined;
    if (key) {
        if (!ticketPattern.test(key) || !await rawDb().prepare(`SELECT 1 FROM upload_tickets
            WHERE object_key=$1 AND owner_id=$2 AND purpose=$3 AND expires_at > now()`).bind(key, accountId, purpose).first())
            fail('O envio da foto expirou ou não pertence a esta conta.', 403);
        try {
            data = (await bucket().get(key, max))?.body;
        } catch (error) {
            if ((error as { status?: number }).status === 413) fail(`A foto deve ter até ${max / (1024 * 1024)} MB.`);
            throw error;
        }
    } else {
        const file = form.get('photo');
        if (file instanceof File) {
            if (file.size > max) fail(`A foto deve ter até ${max / (1024 * 1024)} MB.`);
            data = await file.arrayBuffer();
        }
    }
    if (!data?.byteLength) fail('Escolha uma foto JPG ou PNG.');
    if (data.byteLength > max) fail(`A foto deve ter até ${max / (1024 * 1024)} MB.`);
    const metadata = await sharp(Buffer.from(data)).metadata().catch(() => null);
    if (!metadata?.width || !metadata.height || (metadata.format !== 'png' && metadata.format !== 'jpeg'))
        fail('Formato inválido. Envie uma imagem JPG ou PNG.');
    return metadata.format === 'png'
        ? { data, mime: 'image/png', ext: 'png' }
        : { data, mime: 'image/jpeg', ext: 'jpg' };
}
export async function initialize() {
    const d = rawDb();
    if (await d.prepare('SELECT value FROM settings WHERE key=$1').bind('seed_v1').first()) return;
    const authors = [
        ['demo-marina', 'Marina Costa', 'Cientista de exemplo.', 'CIENTISTA'],
        ['demo-pedro', 'Pedro Alves', 'Observador de exemplo.', 'COMUM'],
        ['demo-ana', 'Ana Souza', 'Pesquisadora de exemplo.', 'CIENTISTA'],
    ];
    const statements: Query[] = [];
    for (const [id, name, bio, role] of authors) {
        statements.push(d.prepare(`INSERT INTO users (id, name, email, birth, password, bio, role, active, is_demo, created_at)
            VALUES ($1, $2, $3, '1995-01-01', '', $4, $5, 0, 1, $6) ON CONFLICT (id) DO NOTHING`)
            .bind(id, name, id + '@example.invalid', bio, role, now()));
    }
    for (const s of catalog) {
        statements.push(d.prepare('INSERT INTO species (id, data) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING').bind(s.id, JSON.stringify(s)));
    }
    const samples = [
        ['guara', 'demo-marina', 'Um encontro no Cerrado', 'Durante a caminhada, observamos o animal à distância. Este é um registro fictício para explorar a plataforma.', -15.658, -47.997, 'Brasília', 'DF', '2026-09-29T09:24:00-03:00'],
        ['mico', 'demo-ana', 'Vida entre as árvores', 'Um grupo atravessando a vegetação. Registro demonstrativo, sem comprovação de avistamento real.', -22.646, -42.396, 'Silva Jardim', 'RJ', '2026-09-28T08:10:00-03:00'],
        ['arara', 'demo-pedro', 'Azul que chama a atenção', 'As araras foram o destaque do passeio. Publicação fictícia para testar as interações.', -19.04, -57.657, 'Corumbá', 'MS', '2026-09-27T15:30:00-03:00'],
        ['onca', 'demo-marina', 'Nas margens do Pantanal', 'Registro de demonstração com fotografia de referência. O ponto no mapa é fictício.', -16.37, -56.623, 'Poconé', 'MT', '2026-09-26T07:18:00-03:00'],
        ['tamandua', 'demo-pedro', 'O Cerrado em movimento', 'Um exemplo de como descrever uma observação sem interferir na vida do animal.', -14.135, -47.514, 'Alto Paraíso de Goiás', 'GO', '2026-09-25T17:05:00-03:00'],
        ['araucaria', 'demo-ana', 'Gigantes da floresta', 'Um registro educativo de flora. Esta publicação e seu ponto no mapa são fictícios.', -25.433, -49.271, 'Curitiba', 'PR', '2026-09-24T10:00:00-03:00'],
    ] as const;
    for (const [sid, authorId, title, description, lat, lon, city, state, date] of samples) {
        const id = 'sample-' + sid;
        const validatedBy = sid === 'arara' || sid === 'tamandua' ? null : 'demo-ana';
        statements.push(d.prepare(`INSERT INTO posts (id, author_id, title, description, image, meeting_location,
            map_point, state, observed_at, created_at, geo_status, validated_by, is_demo, client_id)
            VALUES ($1, $2, $3, $4, $5, $6, point($7, $8), $9, $10, $10, 'ok', $11, 1, $1) ON CONFLICT (id) DO NOTHING`)
            .bind(id, authorId, title, description, '/species/' + sid + '.jpg', legacyLocation(city, state), lon, lat, state, date, validatedBy));
        statements.push(d.prepare('INSERT INTO post_species (post_id, species_id) VALUES ($1, $2) ON CONFLICT DO NOTHING').bind(id, sid));
    }
    statements.push(d.prepare("INSERT INTO settings (key, value) VALUES ('seed_v1', '1') ON CONFLICT (key) DO NOTHING"));
    await d.batch(statements);
}
async function notify(id: string, post: string | null, message: string) { await rawDb().prepare('INSERT INTO notifications(id,user_id,post_id,message,created_at) VALUES($1,$2,$3,$4,$5)').bind(uuid(), id, post, message, now()).run(); }
async function feed(uid: string, offset = 0, limit = 40, mode: 'all' | 'collection' | 'single' | 'atlas' = 'all', pid = '') {
    const filters = mode === 'collection'
        ? 'WHERE p.author_id=$1 OR EXISTS(SELECT 1 FROM saves WHERE post_id=p.id AND user_id=$1)'
        : mode === 'single' ? 'WHERE p.id=$4'
        : mode === 'atlas' ? "WHERE p.map_point IS NOT NULL AND p.geo_status='ok'" : '';
    const params = mode === 'single' ? [uid, limit, offset, pid] : [uid, limit, offset];
    const r = await rawDb().prepare(`SELECT p.*, u.name author_name, u.avatar author_avatar, u.role author_role,
        ARRAY(SELECT species_id FROM post_species WHERE post_id=p.id ORDER BY species_id) species_ids,
        (SELECT COUNT(*)::integer FROM likes WHERE post_id=p.id) likes,
        (SELECT COUNT(*)::integer FROM comments WHERE post_id=p.id) comments_count,
        EXISTS(SELECT 1 FROM likes WHERE post_id=p.id AND user_id=$1) liked,
        EXISTS(SELECT 1 FROM saves WHERE post_id=p.id AND user_id=$1) saved
        FROM posts p JOIN users u ON p.author_id=u.id ${filters}
        ORDER BY p.created_at DESC, p.id DESC LIMIT $2 OFFSET $3`).bind(...params).all<{
            map_point: { x: number; y: number } | null;
        }>();
    return r.results.map(({ map_point, ...post }) => ({ ...post, map_point: map_point ? [map_point.y, map_point.x] : null }));
}
async function dispatch(req: Request) {
    const d = rawDb();
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const method = req.method;
    const u = await user(req);
    if (method !== 'GET' && method !== 'HEAD') {
        const origin = req.headers.get('Origin');
        if (origin && origin !== url.origin)
            fail('Origem da solicitação inválida.', 403);
    }
    if (path[0] === 'game') return gameRoute(req, u?.id, path);
    if (path[0] === 'species' && method === 'GET') {
        const r = await d.prepare('SELECT data FROM species ORDER BY id').all<{
            data: string;
        }>();
        return json({ species: r.results.map(x => JSON.parse(x.data)) });
    }
    if (path[0] === 'feed' && method === 'GET') {
        const offset = Math.trunc(Math.max(0, Math.min(100000, Number(url.searchParams.get('offset')) || 0)));
        const limit = 40;
        const posts = await feed(u?.id || '', offset, limit);
        return json({ posts, more: posts.length === limit });
    }
    if (path[0] === 'atlas' && method === 'GET') {
        return json({ posts: await feed(u?.id || '', 0, 500, 'atlas') });
    }
    if (path[0] === 'collection' && method === 'GET') {
        const a = await user(req, true);
        return json({ posts: await feed(a.id, 0, 500, 'collection') });
    }
    if (path[0] === 'me' && method === 'GET') {
        if (!u)
            return json({ user: null, notifications: [] });
        const n = await d.prepare('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 40').bind(u.id).all();
        return json({ user: publicUser(u), notifications: n.results });
    }
    if (path[0] === 'ranking' && method === 'GET') {
        const r = await d.prepare(`SELECT u.id,u.name,u.avatar,u.role,u.is_demo,COUNT(p.id)::integer count FROM users u JOIN posts p ON u.id=p.author_id AND p.validated_by IS NOT NULL GROUP BY u.id ORDER BY count DESC,u.name LIMIT 100`).all();
        return json({ ranking: r.results });
    }
    if (path[0] === 'auth' && method === 'POST') {
        const data = await readJson(req);
        if (path[1] === 'register') {
            const name = str(data.name, 100);
            const email = str(data.email, 254).toLowerCase();
            if (name.length < 3)
                fail('O nome deve conter pelo menos 3 caracteres.');
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                fail('Informe um e-mail válido.');
            if (await d.prepare('SELECT id FROM users WHERE email=$1').bind(email).first())
                fail('Este e-mail já está cadastrado.', 409);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(data.birth || ''))
                fail('Informe uma data de nascimento válida.');
            const born = new Date(data.birth + 'T12:00:00Z'), today = new Date();
            if (Number.isNaN(born.getTime()) || born > today || born.getUTCFullYear() < 1900 || born.toISOString().slice(0, 10) !== data.birth)
                fail('Data de nascimento inválida.');
            let age = today.getUTCFullYear() - born.getUTCFullYear();
            if (today.getUTCMonth() < born.getUTCMonth() || (today.getUTCMonth() === born.getUTCMonth() && today.getUTCDate() < born.getUTCDate()))
                age--;
            if (age < 13)
                fail('A idade mínima para criar uma conta é 13 anos.');
            const pw = checkPassword(data.password);
            if (pw !== data.confirm)
                fail('As senhas não coincidem.');
            const id = uuid();
            const local = ['localhost', '127.0.0.1'].includes(url.hostname);
            const env = environment();
            const bootstrap = env.ENABLE_LOCAL_ADMIN_BOOTSTRAP === 'true' && local
                && (!env.HOST || ['localhost', '127.0.0.1'].includes(env.HOST)) && env.NODE_ENV !== 'production';
            const created = await d.prepare(`INSERT INTO users (id, name, email, birth, password, created_at)
                VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (email) DO NOTHING`)
                .bind(id, name, email, data.birth, await hash(pw, 10), now()).run();
            if (!created.meta.changes) fail('Este e-mail já está cadastrado.', 409);
            if (bootstrap) await d.batch([
                d.prepare("SELECT pg_advisory_xact_lock(hashtext('extinction1:initial-admin:' || current_schema())::bigint)"),
                d.prepare("UPDATE users SET role='ADMIN' WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM users WHERE role='ADMIN' AND is_demo=0)").bind(id),
            ]);
            return signed(req, await d.prepare('SELECT * FROM users WHERE id=$1').bind(id).first(), false);
        }
        if (path[1] === 'login') {
            const email = str(data.email, 254).toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                fail('Informe um e-mail válido.');
            const a = await d.prepare('SELECT * FROM auth_attempts WHERE email=$1').bind(email).first<any>();
            if (a && a.blocked_until > Date.now())
                fail('Muitas tentativas. Aguarde 5 minutos e tente novamente.', 429);
            const account = await d.prepare('SELECT * FROM users WHERE email=$1 AND active=1').bind(email).first<any>();
            const password = typeof data.password === 'string' ? data.password : '';
            const ok = account?.password && password.length <= 72 && await compare(password, account.password);
            if (!ok) {
                const time = Date.now();
                const attempt = await d.prepare(`INSERT INTO auth_attempts(email,count,blocked_until) VALUES($1,1,0)
                    ON CONFLICT(email) DO UPDATE SET
                    count=CASE WHEN auth_attempts.blocked_until > $2 THEN auth_attempts.count
                        WHEN auth_attempts.blocked_until > 0 THEN 1 ELSE auth_attempts.count+1 END,
                    blocked_until=CASE WHEN auth_attempts.blocked_until > $2 THEN auth_attempts.blocked_until
                        WHEN auth_attempts.blocked_until = 0 AND auth_attempts.count >= 4 THEN $2+300000 ELSE 0 END
                    RETURNING blocked_until`).bind(email, time).first<{ blocked_until: string }>();
                const blocked = Number(attempt?.blocked_until) > time;
                fail(blocked ? 'Muitas tentativas. Aguarde 5 minutos e tente novamente.' : 'E-mail ou senha incorretos.', blocked ? 429 : 401);
            }
            await d.prepare('DELETE FROM auth_attempts WHERE email=$1').bind(email).run();
            return signed(req, account, !!data.remember);
        }
        if (path[1] === 'demo') {
            if (u)
                return signed(req, u, true);
            const id = uuid();
            await d.prepare('INSERT INTO users(id,name,email,birth,password,is_demo,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)').bind(id, 'Explorador de teste', id + '@demo.bioelo.invalid', '1995-01-01', '', 1, now()).run();
            return signed(req, await d.prepare('SELECT * FROM users WHERE id=$1').bind(id).first(), true);
        }
        if (path[1] === 'logout') {
            if (u)
                await d.prepare('UPDATE users SET session_version=session_version+1 WHERE id=$1').bind(u.id).run();
            return clearedSession(req);
        }
        if (path[1] === 'recover') {
            const env = environment();
            if (!recoveryEmailConfigured(env))
                fail('O envio de recuperação por e-mail ainda não foi configurado.', 503);
            const email = str(data.email, 254).toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                fail('Informe um e-mail válido.');
            const a = await d.prepare('SELECT * FROM users WHERE email=$1 AND active=1 AND is_demo=0').bind(email).first<any>();
            if (a) {
                const t = uuid() + uuid();
                const digest = await sha(t);
                const expires = Date.now() + 1800000;
                await d.batch([
                    d.prepare('SELECT id FROM users WHERE id=$1 FOR UPDATE').bind(a.id),
                    d.prepare('DELETE FROM recovery WHERE user_id=$1 OR expires <= $2').bind(a.id, Date.now()),
                    d.prepare('INSERT INTO recovery(token_hash,user_id,expires) SELECT $1,id,$2 FROM users WHERE id=$3 AND active=1')
                        .bind(digest, expires, a.id),
                ]);
                try {
                    const link = new URL('/', env.APP_ORIGIN || url.origin);
                    link.searchParams.set('reset', t);
                    await sendRecoveryEmail(env, email, link.href);
                } catch {
                    await d.prepare('DELETE FROM recovery WHERE token_hash=$1').bind(digest).run();
                    console.warn('O provedor de e-mail não concluiu o envio de recuperação.');
                }
            }
            return json({ message: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.' });
        }
        if (path[1] === 'reset') {
            const rawToken = str(data.token, 100);
            if (!/^[a-f0-9-]{72}$/.test(rawToken)) fail('O link expirou ou já foi utilizado.');
            const t = await sha(rawToken);
            if (!await d.prepare('SELECT 1 FROM recovery WHERE token_hash=$1 AND expires>$2').bind(t, Date.now()).first())
                fail('O link expirou ou já foi utilizado.');
            const p = checkPassword(data.password);
            if (p !== data.confirm)
                fail('As senhas não coincidem.');
            const consumed = await d.prepare(`WITH account AS MATERIALIZED (
                SELECT u.id FROM users u JOIN recovery r ON r.user_id=u.id
                WHERE r.token_hash=$1 AND r.expires>$2 AND u.active=1 FOR UPDATE OF u
            ), redeemed AS (
                DELETE FROM recovery WHERE user_id IN (SELECT id FROM account) RETURNING user_id
            )
            UPDATE users SET password=$3,session_version=session_version+1
            WHERE id IN (SELECT user_id FROM redeemed) RETURNING id`).bind(t, Date.now(), await hash(p, 10)).first();
            if (!consumed) fail('O link expirou ou já foi utilizado.');
            return json({ ok: true });
        }
    }
    if (path[0] === 'media' && method === 'GET') {
        const objectKey = path.slice(1).join('/');
        if (!/^(photos|avatars)\/[a-zA-Z0-9-]+\/[a-zA-Z0-9.-]+$/.test(objectKey))
            fail('Foto não encontrada.', 404);
        const link = mediaPrefix + objectKey;
        const referenced = await d.prepare(`SELECT 1
            WHERE EXISTS (SELECT 1 FROM posts WHERE image=$1) OR EXISTS (SELECT 1 FROM users WHERE avatar=$1)`).bind(link).first();
        if (!referenced) fail('Foto não encontrada.', 404);
        const photos = bucket();
        const obj = await (photos.open ? photos.open(objectKey) : photos.get(objectKey));
        if (!obj)
            return fail('Foto não encontrada.', 404);
        return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'no-store' } });
    }
    if (path[0] === 'uploads' && !path[1] && method === 'POST') {
        if (!u) fail('Entre na sua conta para continuar.', 401);
        return startUpload(await readJson(req), u.id);
    }
    if (path[0] === 'posts' && method === 'POST' && !path[1]) {
        const account = await user(req, true);
        const fd = await readForm(req);
        if (fd.has('owner_id') && str(fd.get('owner_id'), 100) !== account.id)
            fail('Este rascunho pertence a outra conta. Entre na conta original para sincronizá-lo.', 403);
        const title = str(fd.get('title'), 150);
        const description = str(fd.get('description'), 2000);
        const place = fd.has('meeting_location')
            ? str(fd.get('meeting_location'), meetingLocationMaxLength)
            : legacyLocation(str(fd.get('city'), 100), str(fd.get('state'), 2));
        if (!title) fail('Informe o título.');
        const date = str(fd.get('observed_at'), 40);
        if (!date || Number.isNaN(new Date(date).getTime()) || new Date(date).getTime() > Date.now() + 60000)
            fail('Informe uma data e horário válidos, sem data futura.');
        const client = str(fd.get('client_id'), 80);
        if (!/^[a-zA-Z0-9-]{8,80}$/.test(client))
            fail('Identificador do registro inválido.');
        const findExisting = () => d.prepare('SELECT id FROM posts WHERE author_id=$1 AND client_id=$2').bind(account.id, client).first<{ id: string }>();
        const old = await findExisting();
        if (old)
            return json({ id: old.id, already_saved: true });
        let ids: string[] = [];
        try {
            ids = JSON.parse(String(fd.get('species_ids') || '[]'));
        }
        catch {
            fail('Seleção de espécie inválida.');
        }
        if (!Array.isArray(ids) || ids.length > 6 || ids.some(id => !catalog.some(s => s.id === id)))
            fail('Selecione espécies do catálogo.');
        ids = [...new Set(ids)];
        const sample = str(fd.get('sample_photo'), 30);
        const id = uuid();
        let objectKey = '';
        let imageUrl = '';
        let inference: ImageInference | null = null;
        if (sample) {
            if (!catalog.some(s => s.id === sample))
                fail('Foto de exemplo inválida.');
            imageUrl = '/species/' + sample + '.jpg';
        }
        else {
            const im = await readPhoto(fd, account.id, 'post');
            if (!ids.length) {
                inference = await inferSpecies(im.data);
                if (inference.species_id) ids = [inference.species_id];
            }
            objectKey = 'photos/' + account.id + '/' + id + '.' + im.ext;
            await storeMedia(objectKey, im.data, im.mime);
            imageUrl = mediaPrefix + objectKey;
        }
        try {
            await d.batch([
                d.prepare(`INSERT INTO posts (id, author_id, title, description, image, meeting_location, observed_at,
                    created_at, is_demo, client_id, image_inference) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`)
                    .bind(id, account.id, title, description, imageUrl, place || null, new Date(date).toISOString(), now(), account.is_demo || !!sample ? 1 : 0, client, inference),
                ...ids.map(s => d.prepare('INSERT INTO post_species (post_id, species_id) VALUES ($1, $2)').bind(id, s)),
                ...(objectKey ? [d.prepare('DELETE FROM media_deletion_queue WHERE object_key=$1').bind(objectKey)] : []),
            ]);
        }
        catch (error) {
            // A conexão pode cair após o COMMIT. Consulte o registro antes de apagar a foto.
            const saved = await findExisting().catch(() => undefined);
            if (objectKey && saved !== undefined && saved?.id !== id) {
                await d.prepare(`UPDATE media_deletion_queue SET retry_at=now() WHERE object_key=$1`).bind(objectKey).run()
                    .then(cleanupMedia).catch(() => console.warn('Não foi possível agendar a remoção da foto.'));
            }
            if (saved) return json({ id: saved.id, already_saved: true });
            throw error;
        }
        return json({ id, image_inference: inference }, 201);
    }
    if (path[0] === 'posts' && path[1]) {
        const id = path[1];
        const p = await d.prepare('SELECT * FROM posts WHERE id=$1').bind(id).first<any>();
        if (!p)
            fail('Publicação não encontrada.', 404);
        if (method === 'GET' && !path[2])
            return json({ post: (await feed(u?.id || '', 0, 1, 'single', id))[0] });
        if (method === 'GET' && path[2] === 'comments') {
            const r = await d.prepare('SELECT c.*,u.name,u.avatar FROM comments c JOIN users u ON c.author_id=u.id WHERE c.post_id=$1 ORDER BY c.created_at LIMIT 200').bind(id).all();
            return json({ comments: r.results });
        }
        const a = await user(req, true);
        if (method === 'POST' && ['like', 'save'].includes(path[2])) {
            const data: any = await req.json();
            const table = path[2] === 'like' ? 'likes' : 'saves';
            if (typeof data.active !== 'boolean')
                fail('Informe o estado da interação.');
            await d.prepare(data.active ? `INSERT INTO ${table}(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING` : `DELETE FROM ${table} WHERE post_id=$1 AND user_id=$2`).bind(id, a.id).run();
            return json({ active: data.active });
        }
        if (method === 'POST' && path[2] === 'comments') {
            const data: any = await req.json();
            const body = str(data.body, 1000);
            if (!body)
                fail('Digite seu comentário.');
            const cid = uuid();
            await d.prepare('INSERT INTO comments(id,post_id,author_id,body,created_at) VALUES($1,$2,$3,$4,$5)').bind(cid, id, a.id, body, now()).run();
            if (p.author_id !== a.id)
                await notify(p.author_id, id, a.name + ' comentou no seu avistamento.');
            return json({ id: cid }, 201);
        }
        if (method === 'POST' && path[2] === 'report') {
            const data: any = await req.json();
            const reason = str(data.reason, 500);
            if (reason.length < 5)
                fail('Descreva o motivo com pelo menos 5 caracteres.');
            await d.prepare('INSERT INTO reports(id,post_id,user_id,reason,created_at) VALUES($1,$2,$3,$4,$5)').bind(uuid(), id, a.id, reason, now()).run();
            return json({ ok: true });
        }
        if (method === 'POST' && path[2] === 'validate') {
            if (!['ADMIN', 'CIENTISTA'].includes(a.role))
                fail('Somente especialistas podem validar avistamentos.', 403);
            const data: any = await req.json();
            const ids = data.species_ids;
            if (!Array.isArray(ids) || ids.length > 6 || ids.some((x: string) => !catalog.some(s => s.id === x)))
                fail('Selecione espécies válidas.');
            const unique = [...new Set(ids)];
            if (data.geo_approved !== undefined && typeof data.geo_approved !== 'boolean') fail('Informe uma decisão válida sobre a localização.');
            await d.batch([
                d.prepare(`UPDATE posts SET validated_by=$1, geo_status=CASE
                    WHEN map_point IS NULL OR $2::boolean IS NULL THEN geo_status
                    WHEN $2 THEN 'ok' ELSE 'needs_review' END WHERE id=$3`)
                    .bind(unique.length ? a.id : null, data.geo_approved ?? null, id),
                d.prepare('DELETE FROM post_species WHERE post_id=$1').bind(id),
                ...unique.map(x => d.prepare('INSERT INTO post_species(post_id,species_id) VALUES($1,$2)').bind(id, x)),
            ]);
            if (p.author_id !== a.id)
                await notify(p.author_id, id, unique.length ? 'Seu avistamento recebeu validação científica.' : 'A identificação foi removida para revisão.');
            return json({ ok: true });
        }
        if (method === 'PATCH' && !path[2]) {
            if (p.author_id !== a.id)
                fail('Somente o autor pode editar este registro.', 403);
            const data: any = await req.json();
            const title = str(data.title, 150);
            if (!title)
                fail('Informe o título.');
            const description = str(data.description, 2000);
            if (Object.hasOwn(data, 'meeting_location')) {
                const place = str(data.meeting_location, meetingLocationMaxLength) || null;
                await d.prepare(`UPDATE posts SET title=$1, description=$2, meeting_location=$3, validated_by=NULL,
                    map_point=CASE WHEN meeting_location IS DISTINCT FROM $3 THEN NULL ELSE map_point END,
                    geo_status=CASE WHEN meeting_location IS DISTINCT FROM $3 THEN NULL ELSE geo_status END,
                    state=CASE WHEN meeting_location IS DISTINCT FROM $3 THEN NULL ELSE state END WHERE id=$4`)
                    .bind(title, description, place, id).run();
            } else {
                await d.prepare('UPDATE posts SET title=$1,description=$2,validated_by=NULL WHERE id=$3').bind(title, description, id).run();
            }
            return json({ ok: true });
        }
        if (method === 'DELETE' && !path[2]) {
            if (p.author_id !== a.id && a.role !== 'ADMIN')
                fail('Você não pode excluir esta publicação.', 403);
            await d.prepare('DELETE FROM posts WHERE id=$1').bind(id).run();
            await cleanupMedia();
            return json({ ok: true });
        }
    }
    if (path[0] === 'profile') {
        const a = await user(req, true);
        if (method === 'PATCH') {
            const data: any = await req.json();
            const name = str(data.name, 100);
            if (name.length < 3)
                fail('O nome deve conter pelo menos 3 caracteres.');
            if (typeof data.bio === 'string' && data.bio.length > 255)
                fail('A biografia deve ter até 255 caracteres.');
            await d.prepare('UPDATE users SET name=$1,bio=$2 WHERE id=$3').bind(name, str(data.bio, 255), a.id).run();
            return json({ user: publicUser({ ...a, name, bio: str(data.bio, 255) }) });
        }
        if (method === 'POST' && path[1] === 'avatar') {
            const fd = await readForm(req);
            const im = await readPhoto(fd, a.id, 'avatar');
            const k = 'avatars/' + a.id + '/' + uuid() + '.' + im.ext;
            await storeMedia(k, im.data, im.mime);
            const avatar = mediaPrefix + k;
            try {
                const updated = await d.prepare(`WITH changed AS (
                    UPDATE users SET avatar=$1 WHERE id=$2 AND active=1 RETURNING id
                ) DELETE FROM media_deletion_queue WHERE object_key=$3 AND EXISTS (SELECT 1 FROM changed)`)
                    .bind(avatar, a.id, k).run();
                if (!updated.meta.changes) fail('Entre na sua conta para continuar.', 401);
            } catch (error) {
                await d.prepare('UPDATE media_deletion_queue SET retry_at=now() WHERE object_key=$1').bind(k).run()
                    .then(cleanupMedia).catch(() => console.warn('Não foi possível agendar a remoção da foto.'));
                throw error;
            }
            await cleanupMedia();
            return json({ avatar });
        }
        if (method === 'POST' && path[1] === 'password') {
            const data: any = await req.json();
            if (!a.password || !await compare(typeof data.current === 'string' ? data.current : '', a.password))
                fail('A senha atual está incorreta.');
            const pw = checkPassword(data.password);
            if (pw !== data.confirm)
                fail('As senhas não coincidem.');
            await d.prepare('UPDATE users SET password=$1,session_version=session_version+1 WHERE id=$2').bind(await hash(pw, 10), a.id).run();
            return signed(req, { ...a, session_version: a.session_version + 1 }, true);
        }
        if (method === 'DELETE') {
            const data: any = await req.json();
            if (data.confirm !== 'EXCLUIR')
                fail('Digite EXCLUIR para confirmar.');
            if (!a.is_demo && (!a.password || !await compare(typeof data.password === 'string' ? data.password : '', a.password)))
                fail('A senha atual está incorreta.');
            await d.batch([
                d.prepare('DELETE FROM auth_attempts WHERE email=$1').bind(a.email),
                d.prepare('DELETE FROM users WHERE id=$1').bind(a.id),
            ]);
            await cleanupMedia();
            return clearedSession(req);
        }
    }
    if (path[0] === 'notifications' && method === 'POST') {
        const a = await user(req, true);
        const data: any = await req.json();
        if (data.id)
            await d.prepare('UPDATE notifications SET is_read=1 WHERE user_id=$1 AND id=$2').bind(a.id, str(data.id, 80)).run();
        else
            await d.prepare('UPDATE notifications SET is_read=1 WHERE user_id=$1').bind(a.id).run();
        return json({ ok: true });
    }
    if (path[0] === 'expert-request' && method === 'POST') {
        const a = await user(req, true);
        const data: any = await req.json();
        const proof = str(data.proof, 1000);
        if (proof.length < 10)
            fail('Informe seu registro profissional ou vínculo acadêmico e uma referência para comprovação.');
        if (await d.prepare("SELECT id FROM expert_requests WHERE user_id=$1 AND status='pending'").bind(a.id).first())
            fail('Você já tem uma solicitação em análise.');
        await d.prepare('INSERT INTO expert_requests(id,user_id,proof,created_at) VALUES($1,$2,$3,$4)').bind(uuid(), a.id, proof, now()).run();
        return json({ ok: true });
    }
    if (path[0] === 'admin') {
        const a = await user(req, true);
        if (a.role !== 'ADMIN')
            fail('Acesso restrito à administração.', 403);
        if (method === 'GET') {
            const r = await d.prepare('SELECT r.*,u.name,u.email FROM expert_requests r JOIN users u ON r.user_id=u.id ORDER BY r.created_at DESC').all();
            const reports = await d.prepare('SELECT r.*,u.name,p.title FROM reports r JOIN users u ON u.id=r.user_id JOIN posts p ON p.id=r.post_id ORDER BY r.created_at DESC').all();
            return json({ requests: r.results, reports: reports.results });
        }
        if (method === 'POST' && path[1] === 'expert') {
            const data: any = await req.json();
            const r = await d.prepare("SELECT * FROM expert_requests WHERE id=$1 AND status='pending'").bind(str(data.id, 80)).first<any>();
            if (!r)
                fail('Solicitação não encontrada.');
            if (typeof data.approve !== 'boolean')
                fail('Informe a decisão.');
            const stmts = [d.prepare('UPDATE expert_requests SET status=$1 WHERE id=$2').bind(data.approve ? 'approved' : 'rejected', r.id)];
            if (data.approve)
                stmts.push(d.prepare("UPDATE users SET role='CIENTISTA' WHERE id=$1 AND role<>'ADMIN'").bind(r.user_id));
            await d.batch(stmts);
            await notify(r.user_id, null, data.approve ? 'Sua solicitação de especialista foi aprovada.' : 'Sua solicitação de especialista não foi aprovada.');
            return json({ ok: true });
        }
        if (method === 'POST' && path[1] === 'sync') {
            const endpoint = environment().SPECIES_API_URL || 'https://api.inaturalist.org/v1/taxa?q={scientific}&rank=species&per_page=1';
            const updated = await Promise.all(catalog.map(async (s) => { const r = await fetch(endpoint.replace('{scientific}', encodeURIComponent(s.scientific)), { signal: AbortSignal.timeout(10000) }); if (!r.ok)
                fail('Não foi possível consultar a fonte científica. Os dados anteriores foram mantidos.', 503); const data: any = await r.json(); const x = data.results?.find((x: any) => x.name === s.scientific) || data; const code = String(x.conservation_status?.status || x.risk || '').toUpperCase(); if (!risks[code])
                fail('A fonte científica não retornou uma categoria válida para ' + s.common + '.', 502); return { ...s, risk: code, source: x.id ? 'https://www.inaturalist.org/taxa/' + x.id : s.source, reference_date: now(), credit: s.credit }; }));
            await d.batch(updated.map(s => d.prepare('UPDATE species SET data=$1 WHERE id=$2').bind(JSON.stringify(s), s.id)));
            return json({ updated: updated.length });
        }
    }
    return fail('Recurso não encontrado.', 404);
}
export async function handle(req: Request) { try {
    const response = await dispatch(req);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
}
catch (e) {
    if (e instanceof Problem)
        return json({ error: e.message }, e.status);
    const error = e as { name?: string; code?: string };
    console.error('Extinction1 API:', error.name ?? 'Erro', /^[A-Z0-9_]+$/.test(error.code ?? '') ? error.code : '');
    return json({ error: 'Não foi possível concluir a operação. Seus dados no formulário foram preservados; tente novamente.' }, 503);
} }
