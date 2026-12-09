import http from 'node:http';
import packageInfo from '../package.json' with { type: 'json' };
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnvFile } from 'node:process';
import { openStorage } from './storage.mjs';

export const projectRoot = fileURLToPath(new URL('../', import.meta.url));
try { loadEnvFile(path.join(projectRoot, '.env')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

export async function createBioEloServer(options = {}) {
  const api = await import(pathToFileURL(path.join(projectRoot, 'dist/api.mjs')).href);
  const env = { ...process.env, ...options.environment };
  const storage = options.storage || await openStorage(options.dataDirectory || path.resolve(projectRoot, env.DATA_DIR || 'data'), env);
  api.configureStorage({ db: storage.db, photos: storage.photos, env });
  try { await api.initialize(); }
  catch (error) { await storage.close(); throw error; }
  const clientRoot = path.join(projectRoot, 'dist/client');
  const server = http.createServer(async (req, res) => {
    try {
      const base = env.APP_ORIGIN || 'http://' + (req.headers.host || 'localhost');
      const url = new URL(req.url, base);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        if (url.pathname === '/api/health' && req.method === 'GET') {
          const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
          try {
            await storage.db.prepare('SELECT 1').first();
            res.writeHead(200, headers);
            res.end(JSON.stringify({ ok: true, app: 'Extinction1', version: packageInfo.version }));
          } catch {
            res.writeHead(503, headers);
            res.end(JSON.stringify({ ok: false, app: 'Extinction1' }));
          }
          return;
        }
        if (Number(req.headers['content-length']) > 16 * 1024 * 1024) { res.writeHead(413); res.end('Arquivo muito grande.'); req.resume(); return; }
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 16 * 1024 * 1024) { res.writeHead(413); res.end('Arquivo muito grande.'); return; }
          chunks.push(chunk);
        }
        const hasBody = !['GET', 'HEAD'].includes(req.method);
        const request = new Request(url, { method: req.method, headers: req.headers, ...(hasBody ? { body: Buffer.concat(chunks) } : {}) });
        const response = await api.handle(request);
        if (res.destroyed) {
          await response.body?.cancel();
          return;
        }
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (response.body) await pipeline(Readable.fromWeb(response.body), res);
        else res.end();
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
      let pathname;
      try { pathname = decodeURIComponent(url.pathname); }
      catch { res.writeHead(400); res.end('Endereço inválido.'); return; }
      const file = path.resolve(clientRoot, '.' + pathname);
      if (!file.startsWith(clientRoot + path.sep) && file !== clientRoot) { res.writeHead(403); res.end(); return; }
      let target = file;
      try { if (!(await stat(target)).isFile()) target = path.join(clientRoot, 'index.html'); }
      catch {
        const routes = ['/', '/v/comunidade', '/v/atlas', '/v/expedicao', '/v/acervo'];
        if (!routes.includes(pathname)) { res.writeHead(404); res.end('Página não encontrada.'); return; }
        target = path.join(clientRoot, 'index.html');
      }
      const data = await readFile(target);
      const headers = { 'Content-Type': contentTypes[path.extname(target)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
      if (target.endsWith('sw.js')) { headers['Cache-Control'] = 'no-cache'; headers['Service-Worker-Allowed'] = '/'; }
      else if (target.includes(path.sep + 'assets' + path.sep)) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      else headers['Cache-Control'] = 'no-cache';
      res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (res.destroyed && ['ERR_STREAM_PREMATURE_CLOSE', 'ERR_STREAM_UNABLE_TO_PIPE', 'ECONNRESET'].includes(error.code)) return;
      console.error('BioElo:', error.message);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não foi possível concluir a solicitação.');
    }
  });
  server.on('close', () => void storage.close());
  return { server, storage };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { server } = await createBioEloServer();
    const host = process.env.HOST || '127.0.0.1'; const port = Number(process.env.PORT || 3000);
    server.listen(port, host, () => console.log('Extinction1 pronto em http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + port + '\nPara encerrar, pressione Ctrl+C.'));
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  } catch (error) {
    console.error('Não foi possível iniciar o Extinction1. ' + error.message);
    process.exitCode = 1;
  }
}

