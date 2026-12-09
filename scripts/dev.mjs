import { build } from 'esbuild';
import { createServer } from 'vite';
import { createBioEloServer } from '../server/index.mjs';
await build({ entryPoints: ['server/api-entry.ts'], outfile: 'dist/api.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node24', packages: 'external' });
const { server } = await createBioEloServer();
await new Promise((resolve, reject) => server.once('error', reject).listen(3000, '127.0.0.1', resolve));
const vite = await createServer();
await vite.listen(); vite.printUrls();
console.log('API local na porta 3000. Alterações na interface aparecem automaticamente.');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await vite.close(); server.close(); });

