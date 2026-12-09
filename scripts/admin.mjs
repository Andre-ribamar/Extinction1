import { openDatabase } from '../server/database.mjs';
import '../server/index.mjs';
const email = process.argv[2]?.trim().toLowerCase();
if (!email) { console.error('Use: npm run admin -- seu-email@exemplo.com'); process.exit(1); }
const store = await openDatabase();
try {
  const result = await store.db.prepare("UPDATE users SET role='ADMIN' WHERE email=$1 AND is_demo=0").bind(email).run();
  if (!result.meta.changes) throw new Error('Crie primeiro uma conta normal com esse e-mail.');
  console.log('Perfil de administrador concedido. Entre novamente na sua conta.');
} finally { await store.close(); }

