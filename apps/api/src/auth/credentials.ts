import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const dummy = `scrypt-v1:${'0'.repeat(32)}:${'0'.repeat(128)}`;
export const opaqueToken = /^[A-Za-z0-9_-]{43}$/;

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt-v1:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function checkPassword(password: string, stored: string | null) {
  const valid =
    stored !== null && /^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{128}$/.test(stored);
  const [, salt = '', key = ''] = (valid ? stored : dummy).split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(actual, Buffer.from(key, 'hex')) && valid;
}
