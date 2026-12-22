export function readDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const port = env.POSTGRES_PORT ?? '5444';
  if (!/^[1-9]\d*$/.test(port) || Number(port) > 65535) {
    throw new Error(
      'POSTGRES_PORT doit être un entier compris entre 1 et 65535.',
    );
  }

  const {
    POSTGRES_DB: database,
    POSTGRES_USER: user,
    POSTGRES_PASSWORD: password,
  } = env;
  if (!database || !user || !password) {
    throw new Error(
      'Renseignez POSTGRES_DB, POSTGRES_USER et POSTGRES_PASSWORD dans .env.',
    );
  }

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${encodeURIComponent(database)}?connect_timeout=3`;
}
