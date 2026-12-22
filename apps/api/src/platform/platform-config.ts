export function readPlatformLocal(env: NodeJS.ProcessEnv, origin: string) {
  if (
    env.PLATFORM_ADMIN_LOCAL === undefined ||
    env.PLATFORM_ADMIN_LOCAL === 'false'
  )
    return false;
  if (
    env.PLATFORM_ADMIN_LOCAL !== 'true' ||
    env.NODE_ENV === 'production' ||
    new URL(origin).hostname !== '127.0.0.1'
  ) {
    throw new Error(
      'PLATFORM_ADMIN_LOCAL=true est réservé au développement sur 127.0.0.1.',
    );
  }
  return true;
}
