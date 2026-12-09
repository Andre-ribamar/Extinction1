import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import packageInfo from '../package.json' with { type: 'json' };
import { configureStorage, handle, initialize } from '../server/api-bundle.mjs';
import { openStorage } from '../server/storage.mjs';

const reservedPath = '__extinction_path';

export function createVercelHandler(config) {
    const environment = { ...config, DATABASE_URL: config.DATABASE_URL || config.POSTGRES_URL };
    let startup;
    const start = () => startup ??= (async () => {
        const storage = await openStorage(environment.DATA_DIR || '/tmp/extinction1', environment);
        try {
            configureStorage({ db: storage.db, photos: storage.photos, env: environment });
            await initialize();
            return storage;
        } catch (error) {
            await storage.close();
            throw error;
        }
    })().catch(error => {
        startup = undefined;
        throw error;
    });

    async function route(incoming) {
        const protocol = environment.NODE_ENV === 'production' ? 'https:' : 'http:';
        const origin = new URL(protocol + '//' + (incoming.headers.host || 'localhost')).origin;
        const url = new URL(incoming.url, origin);
        if (url.origin !== origin) return Response.json({ error: 'Endereço inválido.' }, { status: 400 });
        if (url.pathname === '/api/dispatch' && url.searchParams.has(reservedPath)) {
            url.pathname = '/api/' + url.searchParams.get(reservedPath);
        }
        url.searchParams.delete(reservedPath);
        const storage = await start();
        if (url.pathname === '/api/health' && incoming.method === 'GET') {
            await storage.db.prepare('SELECT 1').first();
            return Response.json({ ok: true, app: 'Extinction1', version: packageInfo.version });
        }
        const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD';
        return handle(new Request(url, {
            method: incoming.method,
            headers: incoming.headers,
            ...(hasBody ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}),
        }));
    }

    return async function dispatch(incoming, outgoing) {
        try {
            const response = await route(incoming);
            if (outgoing.destroyed) {
                await response.body?.cancel();
                return;
            }
            const headers = Object.fromEntries(response.headers);
            headers['cache-control'] ??= 'no-store';
            headers['x-content-type-options'] ??= 'nosniff';
            outgoing.writeHead(response.status, headers);
            if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
            else outgoing.end();
        } catch (error) {
            if (outgoing.destroyed && ['ERR_STREAM_PREMATURE_CLOSE', 'ERR_STREAM_UNABLE_TO_PIPE', 'ECONNRESET'].includes(error.code)) return;
            const code = String(error?.code || error?.cause?.code || '');
            const storageStatus = /^Supabase Storage recusou .+ \(HTTP (\d{3})\)\.$/.exec(error?.message || '')?.[1];
            const detail = /^[A-Z0-9_]{3,48}$/.test(code) ? code
                : storageStatus ? 'STORAGE_HTTP_' + storageStatus
                : !environment.DATABASE_URL ? 'DATABASE_URL_AUSENTE'
                : error?.name || 'Erro';
            console.error('Extinction1 Vercel:', detail);
            if (!outgoing.headersSent) {
                outgoing.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                outgoing.end(JSON.stringify({ ok: false, error: 'O serviço está indisponível. Tente novamente.' }));
            } else outgoing.destroy();
        }
    };
}

export default createVercelHandler({ ...process.env, NODE_ENV: 'production' });
