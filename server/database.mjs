import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const migrationsDirectory = new URL('./migrations/', import.meta.url);
const supabaseCa = fileURLToPath(new URL('./supabase-prod-ca-2021.crt', import.meta.url));

function connectionString(environment) {
  if (!environment.DATABASE_URL) {
    throw new Error('Configure DATABASE_URL no .env com a conexão PostgreSQL do Supabase. Consulte o README.md.');
  }

  let url;
  try { url = new URL(environment.DATABASE_URL); }
  catch { throw new Error('DATABASE_URL inválida. Copie a URI PostgreSQL e confira a senha.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
    throw new Error('DATABASE_URL deve ser uma URI PostgreSQL.');
  }

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!local) {
    url.searchParams.set('sslmode', 'verify-full');
    url.searchParams.delete('uselibpqcompat');
  }
  if (environment.DATABASE_SSL_CA_FILE) {
    url.searchParams.set('sslrootcert', path.resolve(environment.DATABASE_SSL_CA_FILE));
  } else if (!url.searchParams.has('sslrootcert')) {
    const host = url.hostname.toLowerCase();
    if (host.endsWith('.pooler.supabase.com') || (host.startsWith('db.') && host.endsWith('.supabase.co'))) {
      url.searchParams.set('sslrootcert', supabaseCa);
    }
  }
  return url.toString();
}

async function migrate(client, schema, schemaName) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', ['extinction1:migration:' + schemaName]);
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  await client.query(`REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC`);
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');

  const { rows } = await client.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map(row => row.name));
  const files = (await readdir(migrationsDirectory)).filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    if (applied.has(name)) continue;
    const source = await readFile(new URL(name, migrationsDirectory), 'utf8');
    await client.query(source);
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
  }
}

export async function openDatabase(environment = process.env, { applyMigrations = true } = {}) {
  const schemaName = environment.DATABASE_SCHEMA || 'extinction1';
  if (!/^extinction1(?:_[a-z0-9_]{1,51})?$/.test(schemaName)) {
    throw new Error('DATABASE_SCHEMA deve indicar um esquema privado válido para o Extinction1.');
  }
  const schema = '"' + schemaName + '"';
  const pool = new pg.Pool({
    connectionString: connectionString(environment),
    max: 5,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', error => console.error('Conexão PostgreSQL encerrada:', error.message));

  async function transaction(callback) {
    const client = await pool.connect();
    let discard = false;
    try {
      // O Supavisor pode trocar a conexão PostgreSQL entre transações.
      await client.query(`BEGIN; SET LOCAL search_path TO ${schema}`);
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); }
      catch { discard = true; }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  if (applyMigrations) {
    try { await transaction(client => migrate(client, schema, schemaName)); }
    catch (error) { await pool.end(); throw error; }
  }

  class Query {
    constructor(sql, values = []) { this.sql = sql; this.values = values; }
    bind(...values) { return new Query(this.sql, values); }
    execute(connection) {
      if (connection) return connection.query(this.sql, this.values);
      return transaction(client => client.query(this.sql, this.values));
    }
    async first() { return (await this.execute()).rows[0] ?? null; }
    async all() { return { results: (await this.execute()).rows }; }
    async run() { return { success: true, meta: { changes: (await this.execute()).rowCount ?? 0 } }; }
  }

  let closing;
  return {
    db: {
      prepare: sql => new Query(sql),
      batch: queries => transaction(async client => {
        const results = [];
        for (const query of queries) results.push(await query.execute(client));
        return results;
      }),
    },
    transaction,
    close: () => closing ??= pool.end(),
  };
}
