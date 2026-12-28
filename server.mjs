import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createNettopoServer } from './server/app.mjs';

const rootDir = resolve(fileURLToPath(new URL('.', import.meta.url)));
const envFile = resolve(rootDir, '.env');
if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFile);
  } catch (error) {
    console.warn(`NetTopo: could not read .env (${error.message})`);
  }
}

const distDir = resolve(rootDir, 'dist');
const dataDir = process.env.NETTOPO_DATA_DIR
  ? resolve(process.env.NETTOPO_DATA_DIR)
  : resolve(rootDir, 'data', 'projects');
const port = Number(process.env.PORT) || 8787;
const host = process.env.HOST || '0.0.0.0';
const adminUser = process.env.NETTOPO_ADMIN_USER || 'admin';
const adminPassword = process.env.NETTOPO_ADMIN_PASSWORD || 'admin1234';

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.warn('NetTopo: dist/index.html was not found. Run "npm run build" first.');
}

const server = createNettopoServer({ distDir, dataDir, adminUser, adminPassword });
server.listen(port, host, () => {
  const shownHost = host === '0.0.0.0' ? 'localhost' : host;
  console.log(`NetTopo server listening on http://${shownHost}:${port}`);
  console.log(`Project files: ${dataDir}`);
  console.log(`User file: ${resolve(dataDir, '..', 'users.json')}`);
});
