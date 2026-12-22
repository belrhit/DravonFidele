import { spawnSync } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const ports = {
  web: ['WEB_PORT', '3404'],
  api: ['API_PORT', '4404'],
  postgres: ['POSTGRES_PORT', '5444'],
};

function readPort(service) {
  const [name, fallback] = ports[service];
  const value = process.env[name] ?? fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 65535) {
    throw new Error(`${name} doit être un entier compris entre 1 et 65535.`);
  }
  return value;
}

function checkPorts(services) {
  const seen = new Set();
  for (const service of services) {
    const port = readPort(service);
    if (seen.has(port))
      throw new Error(`Port ${port} attribué plusieurs fois.`);
    seen.add(port);
    const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.error) throw result.error;
    if (result.status === 0) {
      throw new Error(
        `Port ${port} (${service}) occupé. Modifiez ${ports[service][0]} dans .env.\n${result.stdout.trimEnd()}`,
      );
    }
    if (result.status !== 1 || result.stderr) {
      throw new Error(
        `Vérification lsof impossible pour le port ${port}. ${result.stderr.trim()}`,
      );
    }
    console.log(`Port ${port} (${service}) sans écoute détectée.`);
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

try {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'check') {
    checkPorts(args.length ? args : Object.keys(ports));
  } else if (action === 'web') {
    const [mode] = args;
    if (mode !== 'dev' && mode !== 'start')
      throw new Error('Mode Web invalide.');
    checkPorts(['web']);
    readPort('api');
    run(
      'next',
      [
        mode,
        ...(mode === 'dev' ? ['--webpack'] : []),
        '--hostname',
        '127.0.0.1',
        '--port',
        readPort('web'),
      ],
      {
        env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
      },
    );
  } else if (action === 'db') {
    checkPorts(['postgres']);
    run(
      'docker',
      ['compose', '-p', 'saas_fidelite', 'up', '-d', '--wait', 'postgres'],
      { cwd: root },
    );
  } else {
    throw new Error('Action locale inconnue.');
  }
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Échec du lancement local.',
  );
  process.exitCode = 1;
}
