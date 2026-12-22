import { randomUUID } from 'node:crypto';
import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { VerificationTransport } from './auth-settings';

const mailbox = resolve(__dirname, '../../.auth-mail');

export async function localVerificationTransport(
  env: NodeJS.ProcessEnv,
  origin: string,
  directory = mailbox,
): Promise<VerificationTransport | undefined> {
  if (env.AUTH_LOCAL_EMAIL === undefined || env.AUTH_LOCAL_EMAIL === 'false')
    return;
  if (
    env.AUTH_LOCAL_EMAIL !== 'true' ||
    env.NODE_ENV === 'production' ||
    new URL(origin).hostname !== '127.0.0.1'
  ) {
    throw new Error(
      'AUTH_LOCAL_EMAIL=true est réservé au développement sur 127.0.0.1.',
    );
  }

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  if (
    !info.isDirectory() ||
    (info.mode & 0o077) !== 0 ||
    info.uid !== process.getuid?.()
  ) {
    throw new Error(
      'La boîte de développement doit être un dossier privé appartenant à l’utilisateur.',
    );
  }

  return {
    async sendVerification({ email, token, expiresAt, consumer }) {
      const url = new URL(
        consumer ? '/fidelite/confirmer' : '/verification-email',
        origin,
      );
      url.hash = new URLSearchParams({
        token,
        ...(consumer?.programId && { programme: consumer.programId }),
      }).toString();
      await writeFile(
        join(directory, `${randomUUID()}.json`),
        JSON.stringify({ recipient: email, url: url.href, expiresAt }) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
    },
  };
}
