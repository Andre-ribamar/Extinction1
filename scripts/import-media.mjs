import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../server/database.mjs';
import { openFilePhotoStorage, openSupabasePhotoStorage } from '../server/storage.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
try { loadEnvFile(path.join(projectRoot, '.env')); } catch (error) { if (error.code !== 'ENOENT') throw error; }

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
  console.error('Use node scripts/import-media.mjs para conferir ou inclua --apply para copiar. A origem é DATA_DIR/media.');
  process.exitCode = 1;
} else {
  const apply = args[0] === '--apply';
  let database;
  try {
    database = await openDatabase(process.env, { applyMigrations: false });
    const { results } = await database.db.prepare(`SELECT image AS url FROM posts WHERE image LIKE '/api/media/photos/%'
      UNION SELECT avatar AS url FROM users WHERE avatar LIKE '/api/media/avatars/%' ORDER BY url`).all();
    const from = openFilePhotoStorage(path.resolve(projectRoot, process.env.DATA_DIR || 'data'));
    const to = results.length ? await openSupabasePhotoStorage(process.env, { createBucket: apply }) : null;
    const counts = { mode: apply ? 'apply' : 'dry-run', referenced: results.length, copied: 0, would_copy: 0,
      identical: 0, missing_local: 0, invalid_local: 0, conflicts: 0, unlinked: 0, failed: 0 };

    for (const { url } of results) {
      const key = url.slice('/api/media/'.length);
      let data;
      try {
        data = await from.get(key);
        if (data && !validImage(data)) throw new Error('Assinatura de imagem inválida.');
      } catch {
        counts.invalid_local++;
        console.warn('Arquivo local inválido:', key);
        continue;
      }
      if (!data) {
        counts.missing_local++;
        console.warn('Arquivo local ausente:', key);
        continue;
      }
      try {
        const content = Buffer.from(data.body);
        const existing = await to?.get(key);
        if (existing) {
          if (Buffer.from(existing.body).equals(content)) counts.identical++;
          else {
            counts.conflicts++;
            console.warn('O destino contém bytes diferentes:', key);
          }
          continue;
        }
        if (!apply) {
          counts.would_copy++;
          continue;
        }
        const copied = await database.transaction(async client => {
          const statement = key.startsWith('photos/') ? 'SELECT id FROM posts WHERE image=$1 FOR SHARE'
            : 'SELECT id FROM users WHERE avatar=$1 FOR SHARE';
          if (!(await client.query(statement, [url])).rowCount) return false;
          await to.put(key, data.body);
          return true;
        });
        if (copied) counts.copied++;
        else counts.unlinked++;
      } catch {
        counts.failed++;
        console.warn('Não foi possível concluir a comparação ou cópia:', key);
      }
    }
    console.log(JSON.stringify(counts, null, 2));
    if (counts.missing_local || counts.invalid_local || counts.conflicts || counts.failed) process.exitCode = 1;
  } catch (error) {
    console.error('Importação de mídia:', error.message);
    process.exitCode = 1;
  } finally {
    await database?.close();
  }
}

function validImage(media) {
  const bytes = Buffer.from(media.body);
  const signature = media.httpMetadata.contentType === 'image/png'
    ? Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) : Buffer.from([255, 216, 255]);
  return bytes.subarray(0, signature.length).equals(signature);
}
