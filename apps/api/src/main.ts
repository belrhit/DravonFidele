import { createApp } from './app';
import { readCookieSecurity } from './auth/auth-settings';
import { localVerificationTransport } from './auth/local-verification';
import { readApiConfig } from './config';
import { readDatabaseUrl } from './database-config';
import { readPlatformLocal } from './platform/platform-config';

async function main() {
  const config = readApiConfig(process.env);
  const app = await createApp(config, readDatabaseUrl(process.env), {
    platformLocal: readPlatformLocal(process.env, config.webOrigin),
    secureCookie: readCookieSecurity(process.env),
    transport: await localVerificationTransport(process.env, config.webOrigin),
  });
  app.enableShutdownHooks();
  try {
    await app.listen(config.port, '127.0.0.1');
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Échec du démarrage API.',
  );
  process.exitCode = 1;
});
