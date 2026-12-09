import { buildApp } from './app.js';
import { createMemoryRepo } from './repo-memory.js';
import { createPgRepo } from './repo-pg.js';
import { seed } from './seed.js';

const env = process.env;
const produccion = env.NODE_ENV === 'production';

if (produccion && (!env.DATABASE_URL || !env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  console.error('Falta DATABASE_URL o JWT_SECRET (mínimo 32 caracteres).');
  process.exit(1);
}

const repo = env.DATABASE_URL ? createPgRepo(env.DATABASE_URL) : createMemoryRepo();
await repo.init();

const app = await buildApp({
  repo,
  jwtSecret: env.JWT_SECRET || 'solo-para-desarrollo-local-no-usar-en-prod',
  corsOrigin: env.CORS_ORIGIN,
  logger: true,
  // edge-proxy -> backend (ruta /kahvi-api/): un salto de proxy.
  trustProxy: env.TRUST_PROXY === 'false' ? false : 1,
});

if (env.SEED_DEMO !== 'false') await seed(repo, { pin: env.SEED_PIN, log: app.log });

const cerrar = async () => { await app.close(); await repo.close(); process.exit(0); };
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);

await app.listen({ port: Number(env.PORT) || 3000, host: '0.0.0.0' });
