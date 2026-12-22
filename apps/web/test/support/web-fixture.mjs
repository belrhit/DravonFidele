import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

const web = fileURLToPath(new URL('../..', import.meta.url));

async function stop(server, closed, diagnostic) {
  if (server.exitCode === null && server.signalCode === null) {
    if (server.connected) {
      server.send({ type: 'shutdown' }, (error) => {
        if (error && server.exitCode === null && server.signalCode === null) {
          diagnostic(
            `Demande IPC d’arrêt non livrée : ${error.message}. Envoi de SIGTERM.`,
          );
          server.kill('SIGTERM');
        }
      });
    } else {
      server.kill('SIGTERM');
    }
    const force = setTimeout(() => {
      if (server.exitCode === null && server.signalCode === null) {
        diagnostic(
          'Délai de nettoyage Next dépassé. Envoi de SIGKILL au processus de test.',
        );
        server.kill('SIGKILL');
      }
    }, 5000);
    try {
      return await closed;
    } finally {
      clearTimeout(force);
    }
  }
  return closed;
}

export async function withTestWeb(t, env, run) {
  const root = await mkdtemp(join(tmpdir(), 'fidelite-next-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, 'apps', 'web');
  await mkdir(project, { recursive: true });
  await Promise.all([
    cp(join(web, '../../tsconfig.base.json'), join(root, 'tsconfig.base.json')),
    cp(
      join(web, '../../pnpm-workspace.yaml'),
      join(root, 'pnpm-workspace.yaml'),
    ),
    ...['app', 'next.config.mjs', 'package.json', 'tsconfig.json'].map((name) =>
      cp(join(web, name), join(project, name), { recursive: true }),
    ),
    symlink(join(web, 'node_modules'), join(project, 'node_modules'), 'dir'),
  ]);

  const server = fork(
    fileURLToPath(new URL('../next-test-server.mjs', import.meta.url)),
    {
      cwd: project,
      execArgv: [],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: {
        ...process.env,
        NODE_ENV: 'development',
        NEXT_TELEMETRY_DISABLED: '1',
        ...env,
        // Match the Next CLI's watcher limit on macOS.
        ...(process.platform === 'darwin' && {
          WATCHPACK_WATCHER_LIMIT: '20',
        }),
      },
    },
  );
  const closed = new Promise((resolve) =>
    server.once('close', (code, signal) => resolve({ code, signal })),
  );
  let stdout = '';
  let stderr = '';
  server.stdout.setEncoding('utf8').on('data', (chunk) => {
    stdout = (stdout + chunk).slice(-32_768);
  });
  server.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-32_768);
  });

  let failed = false;
  try {
    const [{ port }] = await Promise.race([
      once(server, 'message', { signal: t.signal }),
      closed.then(() => {
        throw new Error('Next a quitté avant de signaler sa disponibilité.');
      }),
    ]);
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
    await run(`http://127.0.0.1:${port}`);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const exited = server.exitCode !== null || server.signalCode !== null;
    const { code, signal } = await stop(server, closed, (message) =>
      t.diagnostic(message),
    );
    if (failed || code !== 0 || signal !== null) {
      t.diagnostic(
        `Next ${exited ? 'sorti avant nettoyage' : 'arrêté au nettoyage'} (code=${code}, signal=${signal})\nstdout:\n${stdout}\nstderr:\n${stderr}`,
      );
    }
    if (!failed) {
      assert.equal(signal, null, 'Next doit se terminer sans arrêt forcé.');
      assert.equal(code, 0, 'Next doit s’arrêter proprement.');
    }
  }
}
