import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';
import { readDatabaseUrl } from '../../dist/database-config.js';
import { Database } from '../../dist/database.js';

const require = createRequire(import.meta.url);

export async function isolatedDatabase(t, seedBefore, migrationName) {
  const url = new URL(readDatabaseUrl(process.env));
  const schema = `fidelite_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new Database(url.href);
  let created = false;
  t.after(async () => {
    try {
      if (created)
        await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin.$disconnect();
    }
  });
  await admin.onModuleInit();
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  created = true;
  url.searchParams.set('schema', schema);

  if (seedBefore) {
    const root = await mkdtemp(join(tmpdir(), 'fidelite-migrations-before-'));
    const source = fileURLToPath(new URL('../../prisma/', import.meta.url));
    try {
      await cp(join(source, 'schema.prisma'), join(root, 'schema.prisma'));
      await mkdir(join(root, 'migrations'));
      const entries = await readdir(join(source, 'migrations'), {
        withFileTypes: true,
      });
      const versions = entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      const cutoff = versions.indexOf(migrationName);
      assert.notEqual(cutoff, -1, 'La migration de référence est introuvable.');
      for (const name of [
        'migration_lock.toml',
        ...versions.slice(0, cutoff),
      ]) {
        await cp(
          join(source, 'migrations', name),
          join(root, 'migrations', name),
          { recursive: true },
        );
      }
      migrate(url.href, 'deploy', ['--schema', join(root, 'schema.prisma')]);
      const fixture = new Database(url.href);
      try {
        await seedBefore(fixture);
      } finally {
        await fixture.$disconnect();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
  for (const action of ['deploy', 'deploy', 'status'])
    migrate(url.href, action);
  return url.href;
}

function migrate(url, action, args = []) {
  const migrated = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', action, ...args],
    {
      env: { ...process.env, DATABASE_URL: url, CHECKPOINT_DISABLE: '1' },
      stdio: 'ignore',
    },
  );
  assert.equal(
    migrated.status,
    0,
    `La commande Prisma migrate ${action} doit réussir.`,
  );
}
