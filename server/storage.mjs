import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { openDatabase } from './database.mjs';

const photoLimit = 10 * 1024 * 1024;
const mediaKeyPattern = /^(photos|avatars|temporary)\/[A-Za-z0-9-]+\/[A-Za-z0-9][A-Za-z0-9.-]*\.(jpeg|jpg|png)$/;
const imageTypes = ['image/jpeg', 'image/png'];

function mediaKey(key) {
  if (!mediaKeyPattern.test(key)) throw new Error('Caminho de mídia inválido.');
  return key;
}

function mimeType(key) {
  return key.endsWith('.png') ? 'image/png' : 'image/jpeg';
}

function tooLarge() {
  return Object.assign(new Error('A foto excede o tamanho permitido.'), { status: 413 });
}

async function readLimited(stream, maxBytes) {
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(new Blob(chunks)).arrayBuffer();
}

export function openFilePhotoStorage(directory) {
  const root = path.resolve(directory, 'media');
  const filename = key => path.join(root, mediaKey(key));
  return {
    async put(key, data) {
      const file = filename(key);
      await mkdir(path.dirname(file), { recursive: true });
      const temp = file + '.' + crypto.randomUUID() + '.tmp';
      try {
        await writeFile(temp, new Uint8Array(data));
        await rename(temp, file);
      } catch (error) {
        await rm(temp, { force: true });
        throw error;
      }
    },
    async get(key, maxBytes = photoLimit) {
      try {
        const file = filename(key);
        if ((await stat(file)).size > maxBytes) throw tooLarge();
        const bytes = await readFile(file);
        return { body: Uint8Array.from(bytes).buffer, httpMetadata: { contentType: mimeType(key) } };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async open(key) {
      try {
        const file = filename(key);
        await stat(file);
        return { body: Readable.toWeb(createReadStream(file)), httpMetadata: { contentType: mimeType(key) } };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async delete(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) await rm(filename(key), { force: true });
    },
  };
}

function storageConfig(environment) {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret } = environment;
  if (!url || !secret) throw new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY para o armazenamento privado.');
  let origin;
  try { origin = new URL(url); }
  catch { throw new Error('SUPABASE_URL deve ser a URL HTTPS do projeto Supabase.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  const secure = origin.protocol === 'https:' || (environment.NODE_ENV !== 'production' && local && origin.protocol === 'http:');
  if (!secure || origin.pathname !== '/' || origin.username || origin.password || origin.search || origin.hash) {
    throw new Error('SUPABASE_URL deve ser a origem do projeto Supabase.');
  }
  const bucket = environment.SUPABASE_STORAGE_BUCKET || 'extinction1-media';
  if (!/^extinction1-media(?:-[a-z0-9][a-z0-9-]{0,39})?$/.test(bucket)) {
    throw new Error('SUPABASE_STORAGE_BUCKET deve usar extinction1-media ou esse prefixo seguido de um sufixo.');
  }

  const headers = { apikey: secret };
  if (!secret.startsWith('sb_secret_')) {
    try {
      const payload = JSON.parse(Buffer.from(secret.split('.')[1], 'base64url').toString('utf8'));
      if (payload.role !== 'service_role') throw new Error('Papel inválido.');
    } catch {
      throw new Error('SUPABASE_SECRET_KEY deve conter uma chave secreta do projeto.');
    }
    headers.Authorization = 'Bearer ' + secret;
  }
  return { base: origin.origin + '/storage/v1', bucket, headers };
}

async function storageStatus(response) {
  if (response.status !== 400) return response.status;
  const body = await response.json().catch(() => null);
  return Number(body?.statusCode) || response.status;
}

export async function openSupabasePhotoStorage(environment, { createBucket = true } = {}) {
  const { base, bucket, headers } = storageConfig(environment);
  const request = (endpoint, options = {}) => fetch(base + endpoint, {
    ...options,
    headers: { ...headers, ...options.headers },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const send = (endpoint, method, data) => request(endpoint, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const reject = (response, operation) => {
    if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
    throw new Error(`Supabase Storage recusou ${operation} (HTTP ${response.status}).`);
  };
  const objectPath = key => '/' + bucket + '/' + mediaKey(key);
  const bucketEndpoint = '/bucket/' + bucket;
  let config = await request(bucketEndpoint);
  if (await storageStatus(config) === 404) {
    if (!config.bodyUsed) await config.body?.cancel();
    if (!createBucket) return null;
    const created = await send('/bucket', 'POST', {
      id: bucket, name: bucket, public: false, file_size_limit: photoLimit, allowed_mime_types: imageTypes,
    });
    if (!created.ok && await storageStatus(created) !== 409) reject(created, 'criar o bucket privado');
    if (!created.bodyUsed) await created.body?.cancel();
    config = await request(bucketEndpoint);
  }
  if (!config.ok) reject(config, 'consultar o bucket');
  const metadata = await config.json();
  if (metadata.public !== false || Number(metadata.file_size_limit) !== photoLimit ||
    !Array.isArray(metadata.allowed_mime_types) || metadata.allowed_mime_types.length !== imageTypes.length ||
    !imageTypes.every(type => metadata.allowed_mime_types.includes(type))) {
    throw new Error('Configure o bucket do Extinction1 como privado, com limite de 10 MiB e tipos image/jpeg e image/png.');
  }

  async function openObject(key, maxBytes) {
    const response = await request('/object/authenticated' + objectPath(key));
    if (await storageStatus(response) === 404) {
      if (!response.bodyUsed) await response.body?.cancel();
      return null;
    }
    if (!response.ok || !response.body) reject(response, 'baixar a imagem');
    if (Number(response.headers.get('Content-Length')) > maxBytes) {
      await response.body.cancel();
      throw tooLarge();
    }
    return { body: response.body, httpMetadata: { contentType: mimeType(key) } };
  }

  async function signUpload(key) {
    const target = '/object/upload/sign' + objectPath(key);
    const response = await send(target, 'POST', {});
    if (!response.ok) reject(response, 'assinar a URL da imagem');
    const signed = (await response.json()).url;
    if (typeof signed !== 'string' || !signed.startsWith(target + '?')) {
      throw new Error('Supabase Storage devolveu uma URL de imagem inválida.');
    }
    const url = new URL(base + signed);
    if (!url.searchParams.get('token')) throw new Error('Supabase Storage devolveu uma URL de imagem sem assinatura.');
    return url.toString();
  }

  return {
    async put(key, data) {
      const response = await request('/object' + objectPath(key), {
        method: 'POST',
        headers: { 'Content-Type': mimeType(key), 'Cache-Control': 'max-age=0', 'x-upsert': 'false' },
        body: data,
      });
      if (!response.ok) reject(response, 'enviar a imagem');
      await response.body?.cancel();
    },
    async get(key, maxBytes = photoLimit) {
      const object = await openObject(key, maxBytes);
      return object && { ...object, body: await readLimited(object.body, maxBytes) };
    },
    open: key => openObject(key, photoLimit),
    async delete(keys) {
      const prefixes = (Array.isArray(keys) ? keys : [keys]).map(mediaKey);
      if (!prefixes.length) return;
      const response = await send('/object/' + bucket, 'DELETE', { prefixes });
      if (!response.ok) reject(response, 'excluir as imagens');
      await response.body?.cancel();
    },
    createUploadUrl(key) {
      if (!key.startsWith('temporary/')) throw new Error('O envio assinado deve usar mídia temporária.');
      return signUpload(key);
    },
  };
}

export async function openStorage(directory, environment = process.env) {
  const remote = environment.NODE_ENV === 'production' || environment.SUPABASE_URL || environment.SUPABASE_SECRET_KEY;
  const photos = remote ? await openSupabasePhotoStorage(environment) : openFilePhotoStorage(directory);
  const database = await openDatabase(environment);
  let flushing;
  const flushDeletions = () => flushing ??= database.transaction(async client => {
    await client.query(`WITH expired AS (
        SELECT object_key FROM upload_tickets WHERE expires_at <= now()
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      ), removed AS (
        DELETE FROM upload_tickets USING expired
        WHERE upload_tickets.object_key = expired.object_key RETURNING upload_tickets.object_key
      )
      INSERT INTO media_deletion_queue (object_key) SELECT object_key FROM removed
      ON CONFLICT (object_key) DO NOTHING`);
    const { rows } = await client.query(`SELECT object_key,
        EXISTS (SELECT 1 FROM posts WHERE image LIKE '/api/media/%' AND image = '/api/media/' || object_key) OR
        EXISTS (SELECT 1 FROM users WHERE avatar LIKE '/api/media/%' AND avatar = '/api/media/' || object_key) AS linked
      FROM media_deletion_queue WHERE retry_at <= now()
      ORDER BY retry_at, queued_at LIMIT 25 FOR UPDATE OF media_deletion_queue SKIP LOCKED`);
    const keys = rows.map(row => row.object_key);
    if (!keys.length) return 0;
    try {
      const unlinked = rows.filter(row => !row.linked).map(row => row.object_key);
      if (unlinked.length) await photos.delete(unlinked);
    } catch (error) {
      await client.query(`UPDATE media_deletion_queue SET attempts = attempts + 1,
        retry_at = now() + (LEAST(attempts + 1, 12) * interval '5 minutes') WHERE object_key = ANY($1)`, [keys]);
      console.error('Falha temporária ao excluir mídias:', error.message);
      return 0;
    }
    await client.query('DELETE FROM media_deletion_queue WHERE object_key = ANY($1)', [keys]);
    return keys.length;
  }).finally(() => { flushing = undefined; });
  return { ...database, photos: { ...photos, flushDeletions } };
}
