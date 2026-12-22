import { userInfo } from 'node:os';
import { localVerificationTransport } from '../auth/local-verification';
import { readApiConfig } from '../config';
import { Database } from '../database';
import { readDatabaseUrl } from '../database-config';
import { changeLocalAdmin } from './provision';
import { readPlatformLocal } from './platform-config';

async function readPassword() {
  if (process.stdin.isTTY)
    throw new Error('Transmettez le mot de passe sur stdin sans écho.');
  let password = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    password += String(chunk);
    if (Buffer.byteLength(password) > 258)
      throw new Error('Mot de passe trop long.');
  }
  return password.replace(/\r?\n$/, '');
}

async function main() {
  const [action, email, ...extra] = process.argv.slice(2);
  if (
    (action !== 'provision' && action !== 'recover') ||
    !email ||
    extra.length
  ) {
    throw new Error(
      'Usage : pnpm platform:admin provision|recover <email> (mot de passe sur stdin).',
    );
  }
  const { webOrigin } = readApiConfig(process.env);
  if (!readPlatformLocal(process.env, webOrigin))
    throw new Error(
      'Activez explicitement PLATFORM_ADMIN_LOCAL pour cette opération.',
    );
  const transport = await localVerificationTransport(process.env, webOrigin);
  if (!transport)
    throw new Error(
      'Activez AUTH_LOCAL_EMAIL pour la boîte de vérification privée.',
    );
  const password = await readPassword();
  const db = new Database(readDatabaseUrl(process.env));
  try {
    await db.onModuleInit();
    const result = await changeLocalAdmin(
      db,
      action,
      { email, password },
      userInfo().uid,
      transport,
    );
    const messages = {
      unchanged:
        'Compte dédié déjà provisionné. Autorisation et mot de passe inchangés.',
      provisioned:
        'Compte dédié provisionné. Confirmez l’adresse via la boîte privée.',
      recovered:
        'Mot de passe remplacé et anciennes sessions révoquées. Si nécessaire, confirmez l’adresse via la boîte privée.',
    };
    console.log(messages[result]);
  } catch {
    // Prisma and transport errors can contain details that the operator need not log.
    throw new Error(
      'Opération refusée ou incomplète. Vérifiez la configuration, le compte dédié et le journal plateforme.',
    );
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Échec de la commande locale.',
  );
  process.exitCode = 1;
});
