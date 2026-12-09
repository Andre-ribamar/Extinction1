import { openDatabase } from '../server/database.mjs';
import { openStorage } from '../server/storage.mjs';
import { createBioEloServer } from '../server/index.mjs';

export async function createTestServer(dataDirectory, environment = {}) {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('Configure TEST_DATABASE_URL com um PostgreSQL de testes. Consulte docs/VERIFICACAO.md.');
  const schema = 'extinction1_test_' + crypto.randomUUID().replaceAll('-', '');
  const config = {
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    APP_ORIGIN: undefined,
    EMAIL_ENDPOINT: undefined,
    EMAIL_TOKEN: undefined,
    RESEND_API_KEY: undefined,
    RECOVERY_EMAIL_FROM: undefined,
    SUPABASE_URL: undefined,
    SUPABASE_SECRET_KEY: undefined,
    SUPABASE_STORAGE_BUCKET: undefined,
    ENABLE_LOCAL_ADMIN_BOOTSTRAP: 'true',
    ...environment,
    DATABASE_URL: databaseUrl,
    DATABASE_SCHEMA: schema,
    DATABASE_SSL_CA_FILE: process.env.TEST_DATABASE_SSL_CA_FILE,
  };
  const storage = await openStorage(dataDirectory, { ...config, NODE_ENV: 'development' });
  const { server } = await createBioEloServer({ storage, environment: config });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function close(verifyAfterRestart) {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await storage.close();
    const reopened = await openDatabase(config);
    try { await verifyAfterRestart?.(reopened.db); }
    finally {
      try { await reopened.db.prepare(`DROP SCHEMA "${schema}" CASCADE`).run(); }
      finally { await reopened.close(); }
    }
  }

  return { close, origin, storage, environment: config };
}
