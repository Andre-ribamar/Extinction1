import { spawn } from 'node:child_process';
import { build as bundle } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
// O processo do Vite termina antes de preparar o service worker definitivo.
await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: root, stdio: 'inherit' });
  child.once('error', reject);
  child.once('exit', code => code === 0 ? resolve() : reject(new Error('Compilação da interface falhou: ' + code)));
});
await mkdir(path.join(root, 'dist'), { recursive: true });
await bundle({ entryPoints: [path.join(root, 'server/api-entry.ts')], outfile: path.join(root, 'dist/api.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node24', packages: 'external' });
const files = await readdir(path.join(root, 'dist/client/assets'), { recursive: true });
const assets = files.filter(name => /\.(js|css|woff2|png|svg)$/.test(name)).map(name => '/assets/' + name.replaceAll(path.sep, '/'));
if (!assets.length) throw new Error('Nenhum recurso da interface foi compilado.');
const signature = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12);
let worker = await readFile(path.join(root, 'public/sw.js'), 'utf8');
if (!worker.includes('const BUILD_ASSETS = [];')) throw new Error('Modelo do cache não encontrado.');
worker = worker.replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + JSON.stringify(assets) + ';');
worker = worker.replace("const CACHE = 'extinction1-dev';", "const CACHE = 'extinction1-" + signature + "';");
await writeFile(path.join(root, 'dist/client/sw.js'), worker);
console.log('Extinction1: interface, API e arquivos offline compilados.');
