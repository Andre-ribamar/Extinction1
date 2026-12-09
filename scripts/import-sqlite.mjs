import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../server/database.mjs';
import { projectRoot } from '../server/index.mjs';

// A ordem respeita as chaves estrangeiras do novo esquema.
const tables = [
  ['users', 'id name email birth password bio avatar role active session_version is_demo created_at'],
  ['settings', 'key value'],
  ['species', 'id data'],
  ['posts', 'id author_id title description image meeting_location observed_at created_at validated_by is_demo client_id map_point state geo_status'],
  ['post_species', 'post_id species_id'],
  ['comments', 'id post_id author_id body created_at'],
  ['likes', 'post_id user_id'],
  ['saves', 'post_id user_id'],
  ['notifications', 'id user_id post_id message is_read created_at'],
  ['auth_attempts', 'email count blocked_until'],
  ['recovery', 'token_hash user_id expires'],
  ['reports', 'id post_id user_id reason created_at'],
  ['expert_requests', 'id user_id proof status created_at'],
  ['expedition_cards', 'user_id species_id discovered_at'],
  ['expedition_claims', 'user_id mission_id claimed_at'],
];

function migratePost(row) {
  const hasPoint = Number.isFinite(row.latitude) && Math.abs(row.latitude) <= 90
    && Number.isFinite(row.longitude) && Math.abs(row.longitude) <= 180;
  const state = row.state?.trim() || null;
  return {
    ...row,
    meeting_location: [row.city?.trim(), state].filter(Boolean).join(', ').slice(0, 200).trim() || null,
    map_point: hasPoint ? `(${row.longitude},${row.latitude})` : null,
    geo_status: hasPoint ? row.geo_status === 'ok' ? 'ok' : 'needs_review' : null,
    state,
  };
}

async function copyTable(client, sqlite, table, columns) {
  const fields = columns.split(' ');
  const params = fields.map((_, index) => '$' + (index + 1)).join(', ');
  const insert = `INSERT INTO ${table} (${fields.join(', ')}) VALUES (${params})`;
  let count = 0;
  for (const row of sqlite.prepare(`SELECT * FROM ${table}`).iterate()) {
    const data = table === 'posts' ? migratePost(row) : row;
    await client.query(insert, fields.map(field => data[field]));
    count++;
  }
  return count;
}

const sourcePath = process.argv[2] || path.resolve(projectRoot, process.env.DATA_DIR || 'data', 'bioelo.sqlite');
let source;
let target;
try {
  source = new DatabaseSync(sourcePath, { readOnly: true });
  source.exec('BEGIN');
  const available = new Set(source.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(table => table.name));
  if (!available.has('posts') || !available.has('users')) {
    throw new Error('O arquivo não contém o banco SQLite do Extinction1.');
  }
  target = await openDatabase();
  const imported = await target.transaction(async client => {
    await client.query('LOCK TABLE users, settings IN SHARE ROW EXCLUSIVE MODE');
    const { rows: [status] } = await client.query('SELECT EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM settings) AS occupied');
    if (status.occupied) throw new Error('O esquema de destino já contém dados. Faça a importação antes de iniciar a aplicação pela primeira vez.');
    let count = 0;
    for (const [table, columns] of tables) {
      if (available.has(table)) count += await copyTable(client, source, table, columns);
    }
    return count;
  });
  console.log(`${imported} registros importados para o PostgreSQL. Use a mesma pasta de mídia na nova instalação.`);
} catch (error) {
  console.error('A importação não foi concluída. ' + error.message);
  process.exitCode = 1;
} finally {
  source?.close();
  await target?.close();
}
