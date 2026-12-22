import { newCredentials } from '../auth/auth-input';
import {
  VERIFICATION_TTL,
  type VerificationTransport,
} from '../auth/auth-settings';
import { digest, hashPassword, newToken } from '../auth/credentials';
import type { Database } from '../database';
import type { Prisma } from '../../generated/prisma';
import { recordPlatformEvent } from './platform-audit';

class ProvisionDenied extends Error {}

async function issueVerification(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + VERIFICATION_TTL * 1000);
  await tx.emailVerificationToken.create({
    data: { userId, tokenHash: digest(token), expiresAt },
    select: { id: true },
  });
  return { token, expiresAt };
}

export async function changeLocalAdmin(
  db: Database,
  action: 'provision' | 'recover',
  input: { email: string; password: string },
  operatorUid: number,
  transport: VerificationTransport,
) {
  let targetId: string | undefined;
  try {
    const { email, password } = newCredentials(input);
    const passwordHash = await hashPassword(password);
    const outcome = await db.$transaction(async (tx) => {
      // Concurrent CLI operations for the same normalized identity are serialized.
      await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended(${`platform-admin:${email}`}, 0))`;
      const existing = await tx.user.findUnique({
        where: { emailNormalized: email },
        select: {
          id: true,
          status: true,
          emailVerifiedAt: true,
          platformAdmin: { select: { revokedAt: true } },
          _count: { select: { memberships: true } },
        },
      });
      targetId = existing?.id;
      if (
        existing &&
        (existing.status !== 'active' ||
          !existing.platformAdmin ||
          existing.platformAdmin.revokedAt ||
          existing._count.memberships)
      ) {
        throw new ProvisionDenied();
      }

      if (action === 'provision') {
        if (existing) {
          await recordPlatformEvent(tx, {
            action,
            result: 'unchanged',
            targetId,
            operatorUid,
          });
          return { result: 'unchanged' } as const;
        }
        const user = await tx.user.create({
          data: {
            emailNormalized: email,
            status: 'active',
            passwordHash,
            platformAdmin: { create: {} },
          },
          select: { id: true },
        });
        const verification = await issueVerification(tx, user.id, new Date());
        await recordPlatformEvent(tx, {
          action,
          result: 'success',
          targetId: user.id,
          operatorUid,
        });
        return {
          result: 'provisioned',
          targetId: user.id,
          verification,
        } as const;
      }

      if (!existing) throw new ProvisionDenied();
      const now = new Date();
      let verification;
      if (!existing.emailVerifiedAt) {
        await tx.emailVerificationToken.updateMany({
          where: { userId: existing.id, consumedAt: null },
          data: { consumedAt: now },
        });
        verification = await issueVerification(tx, existing.id, now);
      }
      await tx.user.update({
        where: { id: existing.id },
        data: { passwordHash },
        select: { id: true },
      });
      await tx.authSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await recordPlatformEvent(tx, {
        action,
        result: 'success',
        targetId: existing.id,
        operatorUid,
      });
      return {
        result: 'recovered',
        targetId: existing.id,
        verification,
      } as const;
    });
    if ('verification' in outcome && outcome.verification) {
      targetId = outcome.targetId;
      await transport.sendVerification({ email, ...outcome.verification });
    }
    return outcome.result;
  } catch (error) {
    await recordPlatformEvent(db, {
      action,
      result: error instanceof ProvisionDenied ? 'denied' : 'error',
      targetId,
      operatorUid,
    });
    throw new Error(
      error instanceof ProvisionDenied
        ? 'Adresse déjà utilisée ou compte plateforme non admissible.'
        : 'Opération locale incomplète. Vérifiez la base et la boîte privée. Au besoin, utilisez recover sur le compte dédié.',
    );
  }
}
