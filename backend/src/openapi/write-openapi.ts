import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildOpenApi } from './openapi.js';

const target = fileURLToPath(new URL('../../../docs/api/openapi.json', import.meta.url));
await mkdir(fileURLToPath(new URL('../../../docs/api/', import.meta.url)), { recursive: true });
await writeFile(target, `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
