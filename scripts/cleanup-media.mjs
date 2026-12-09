import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { openStorage } from '../server/storage.mjs';

const root = new URL('../', import.meta.url);
try { loadEnvFile(fileURLToPath(new URL('.env', root))); } catch (error) { if (error.code !== 'ENOENT') throw error; }

let storage;
try {
  const databaseHost = new URL(process.env.DATABASE_URL || 'postgresql://localhost').hostname;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(databaseHost);
  const environment = local ? process.env : { ...process.env, NODE_ENV: 'production' };
  storage = await openStorage(process.env.DATA_DIR || fileURLToPath(new URL('data/', root)), environment);
  let processed = 0;
  for (let batch = 0; batch < 20; batch++) {
    const count = await storage.photos.flushDeletions();
    processed += count;
    if (count === 0) break;
  }
  const pending = await storage.db.prepare(`SELECT
      (SELECT count(*)::integer FROM media_deletion_queue) AS pending_deletions,
      (SELECT count(*)::integer FROM media_deletion_queue WHERE retry_at <= now()) AS ready_deletions,
      (SELECT count(*)::integer FROM upload_tickets WHERE expires_at <= now()) AS expired_uploads`).first();
  console.log(JSON.stringify({ processed, ...pending }, null, 2));
} catch (error) {
  console.error('Limpeza de mídia:', error.message);
  process.exitCode = 1;
} finally {
  await storage?.close();
}
