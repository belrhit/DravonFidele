import console from 'node:console';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readDatabaseUrl } from '../dist/database-config.js';

const require = createRequire(import.meta.url);

try {
  const action = process.argv[2];
  if (action !== 'deploy' && action !== 'status') {
    throw new Error('Commande de migration attendue : deploy ou status.');
  }

  const result = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', action],
    {
      env: {
        ...process.env,
        DATABASE_URL: readDatabaseUrl(process.env),
        CHECKPOINT_DISABLE: '1',
      },
      stdio: 'ignore',
    },
  );

  if (result.status !== 0) {
    throw new Error(
      'Prisma a échoué. Vérifiez PostgreSQL, .env et l’état des migrations.',
    );
  }
  console.log(
    action === 'deploy' ? 'Migrations appliquées.' : 'Migrations à jour.',
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Échec de la migration locale.',
  );
  process.exitCode = 1;
}
