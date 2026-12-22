import console from 'node:console';
import { once } from 'node:events';
import { createServer } from 'node:http';
import process from 'node:process';
import next from 'next';
import { flushAllTraces } from 'next/dist/trace/index.js';

const hostname = '127.0.0.1';
const server = createServer();
let stopping = false;

async function start() {
  const listening = once(server, 'listening');
  server.listen(0, hostname);
  await listening;

  const { port } = server.address();
  const app = next({
    dev: true,
    webpack: true,
    dir: process.cwd(),
    hostname,
    port,
    httpServer: server,
  });
  await app.prepare();
  return { app, port };
}

async function close() {
  const drained = new Promise((resolve, reject) => {
    server.close((error) => {
      if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
      else resolve();
    });
  });
  server.closeIdleConnections();

  const { app } = await started;
  // Next 16.2.9's dev CLI closes the HMR handler separately from app.close().
  app.getInit().closeUpgraded();
  await drained;
  await app.close();
  await flushAllTraces();
}

function shutdown() {
  if (stopping) return;
  stopping = true;
  close().then(
    () => {
      // Next's dev CLI also exits explicitly after cleanup because dev watchers can remain referenced.
      process.exit(0);
    },
    (error) => {
      console.error('Échec de la fermeture du serveur Next de test.', error);
      process.exit(1);
    },
  );
}

process.on('message', (message) => {
  if (message?.type === 'shutdown') shutdown();
});
process.once('disconnect', shutdown);
process.once('SIGTERM', shutdown);

const started = start();
const { app, port } = await started;
if (!stopping) {
  server.on('request', app.getRequestHandler());
  process.send({ port });
}
