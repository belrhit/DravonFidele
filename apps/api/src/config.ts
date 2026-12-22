export interface ApiConfig {
  port: number;
  webOrigin: string;
}

export function readApiConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const port = readPort('API_PORT', env.API_PORT ?? '4404');
  const webPort = readPort('WEB_PORT', env.WEB_PORT ?? '3404');
  const webOrigin = env.WEB_ORIGIN || `http://127.0.0.1:${webPort}`;
  const url = URL.parse(webOrigin);
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== webOrigin
  ) {
    throw new Error('WEB_ORIGIN doit être une origine HTTP(S) exacte.');
  }

  return { port, webOrigin };
}

function readPort(name: string, value: string) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 65535) {
    throw new Error(`${name} doit être un entier compris entre 1 et 65535.`);
  }
  return Number(value);
}
