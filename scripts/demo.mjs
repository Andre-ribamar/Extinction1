import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { projectRoot } from '../server/index.mjs';

const host = '127.0.0.1';
const pgPort = 55484;
const appPort = 3100;
const schema = 'extinction1_avaliacao';
const root = path.resolve(projectRoot, process.env.EXTINCTION_DEMO_DIR || 'demo-data');
const passwordFile = path.join(root, 'postgres-password');
const databaseDir = path.join(root, 'postgres');
const origin = 'http://' + host + ':' + appPort;
const action = process.argv[2];

async function localPassword() {
    await mkdir(root, { recursive: true, mode: 0o700 });
    try {
        await writeFile(passwordFile, randomBytes(24).toString('hex'), { flag: 'wx', mode: 0o600 });
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
    return (await readFile(passwordFile, 'utf8')).trim();
}

async function checkPort(port) {
    const probe = createServer();
    await new Promise((resolve, reject) => {
        probe.once('error', reject);
        probe.listen(port, host, () => probe.close(resolve));
    });
}

async function consulta() {
    const password = (await readFile(passwordFile, 'utf8')).trim();
    const db = new Client({ host, port: pgPort, database: 'postgres', user: 'extinction_demo', password });
    await db.connect();
    try {
        const sql = await readFile(path.join(projectRoot, 'demonstracao', 'consulta.sql'), 'utf8');
        const { rows } = await db.query(sql);
        console.log('Avistamentos de demonstração no PostgreSQL: ' + rows.length);
        for (const row of rows) {
            console.log(JSON.stringify(row, null, 2));
        }
    } finally {
        await db.end();
    }
}

async function demo() {
    await checkPort(pgPort);
    if (action !== '--verificar') await checkPort(appPort);
    const password = await localPassword();
    const pg = new EmbeddedPostgres({
        databaseDir, port: pgPort, user: 'extinction_demo', password, authMethod: 'scram-sha-256',
        autoRehydrateSymlinks: true, initdbFlags: ['--locale=C', '--encoding=UTF8'],
        postgresFlags: ['-h', host, '-c', 'unix_socket_directories='],
        onLog: () => {},
    });
    try {
        await access(path.join(databaseDir, 'PG_VERSION'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        console.log('Preparando o PostgreSQL local para a primeira execução...');
        await pg.initialise();
    }
    await pg.start();
    const connectionString = 'postgresql://extinction_demo:' + password + '@' + host + ':' + pgPort + '/postgres';
    try {
        if (action === '--verificar') {
            const child = spawn(process.execPath, ['scripts/verify-assessment.mjs'], {
                cwd: projectRoot, stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: connectionString,
                    EXTINCTION_EVIDENCE_PATH: path.join(root, 'evidencias-avaliacao-execucao.json') },
            });
            const status = await new Promise((resolve, reject) => {
                child.once('error', reject);
                child.once('exit', resolve);
            });
            process.exitCode = status ?? 1;
            return;
        }
        const { createBioEloServer } = await import('../server/index.mjs');
        const { server, storage } = await createBioEloServer({
            dataDirectory: path.join(root, 'app'),
            environment: {
                DATABASE_URL: connectionString, DATABASE_SCHEMA: schema, DATABASE_SSL_CA_FILE: undefined,
                APP_ORIGIN: origin, NODE_ENV: 'development', EMAIL_ENDPOINT: undefined,
                ENABLE_LOCAL_ADMIN_BOOTSTRAP: 'true',
                SUPABASE_URL: undefined, SUPABASE_SECRET_KEY: undefined,
                SUPABASE_SERVICE_ROLE_KEY: undefined, SUPABASE_STORAGE_BUCKET: undefined,
            },
        });
        try {
            await new Promise((resolve, reject) => server.once('error', reject).listen(appPort, host, resolve));
            console.log('\nExtinction1 pronto em ' + origin);
            console.log('Em outro terminal, nesta pasta, rode npm run demo -- --consulta');
            console.log('Para encerrar, pressione Ctrl+C.\n');
            await new Promise(resolve => {
                process.once('SIGINT', resolve);
                process.once('SIGTERM', resolve);
            });
        } finally {
            await new Promise(resolve => server.close(resolve));
            await storage.close();
        }
    } finally {
        await pg.stop();
    }
}

try {
    if (action === '--consulta') await consulta();
    else if (!action || action === '--verificar') await demo();
    else throw new Error('Use npm run demo, npm run demo -- --consulta ou npm run demo -- --verificar.');
} catch (error) {
    console.error('Demonstração: ' + error.message);
    if (error.code === 'EADDRINUSE') console.error('As portas locais 3100 e 55484 precisam estar livres.');
    if (action === '--consulta') console.error('Abra a demonstração antes de consultar o banco.');
    process.exitCode = 1;
}
