import { readdir } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../server/database.mjs';

const environmentFile = fileURLToPath(new URL('../.env', import.meta.url));
try { loadEnvFile(environmentFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }

const command = process.argv[2];
if (!['migrate', 'verify'].includes(command)) {
  console.error('Use node scripts/maintain.mjs migrate ou node scripts/maintain.mjs verify.');
  process.exitCode = 1;
} else {
  let connection;
  try {
    connection = await openDatabase(process.env, { applyMigrations: command === 'migrate' });
    const { db } = connection;
    const { results: applied } = await db.prepare('SELECT name FROM schema_migrations ORDER BY name').all();
    const files = (await readdir(new URL('../server/migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
    if (files.some(name => !applied.some(row => row.name === name))) {
      throw new Error('Há migrations versionadas pendentes.');
    }

    const { results: relations } = await db.prepare(`SELECT c.relname AS name, c.relrowsecurity AS rls,
      (SELECT count(*)::integer FROM pg_constraint WHERE conrelid = c.oid AND contype = 'f') AS foreign_keys,
      ARRAY(SELECT pr.rolname::text FROM pg_roles pr
        WHERE pr.rolname IN ('anon', 'authenticated', 'service_role')
          AND (has_schema_privilege(pr.oid, n.oid, 'USAGE,CREATE')
            OR has_table_privilege(pr.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
        ORDER BY pr.rolname) AS api_grants
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p') ORDER BY c.relname`).all();
    const unprotected = relations.filter(relation => !relation.rls || relation.api_grants.length).map(relation => relation.name);
    if (!relations.length || unprotected.length) {
      throw new Error(`Confira o RLS e os privilégios do esquema. Tabelas sinalizadas: ${unprotected.join(', ') || 'esquema vazio'}.`);
    }

    console.log(JSON.stringify({ migrations: applied.map(row => row.name), tables: relations }, null, 2));
  } catch (error) {
    console.error('Verificação do banco:', error.message);
    process.exitCode = 1;
  } finally {
    await connection?.close();
  }
}
