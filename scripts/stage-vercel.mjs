import { copyFile } from 'node:fs/promises';

await copyFile(new URL('../dist/api.mjs', import.meta.url), new URL('../server/api-bundle.mjs', import.meta.url));
