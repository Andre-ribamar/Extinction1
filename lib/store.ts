/** Contratos de persistência independentes da hospedagem. */
export interface Query {
  bind(...values: unknown[]): Query;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: { changes: number } }>;
}
export interface Database { prepare(sql: string): Query; batch(queries: Query[]): Promise<unknown[]>; }
export interface PhotoStorage {
  put(key: string, data: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, maxBytes?: number): Promise<{ body: ArrayBuffer; httpMetadata?: { contentType?: string } } | null>;
  open?(key: string): Promise<{ body: ReadableStream<Uint8Array>; httpMetadata?: { contentType?: string } } | null>;
  delete(keys: string | string[]): Promise<unknown>;
  createUploadUrl?(key: string): Promise<string>;
  flushDeletions?(): Promise<void>;
}
type Storage = { db: Database; photos: PhotoStorage; env: Record<string, string | undefined> };
let storage: Storage | undefined;
export function configureStorage(value: Storage) { storage = value; }
function current(): Storage {
  if (!storage) throw new Error('O armazenamento do BioElo ainda não foi iniciado.');
  return storage;
}
export const rawDb = () => current().db;
export const bucket = () => current().photos;
export const environment = () => current().env;

