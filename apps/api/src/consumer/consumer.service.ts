import {
  Inject,
  Injectable,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma';
import { SESSION_TTL, type VerificationTransport } from '../auth/auth-settings';
import { digest, newToken } from '../auth/credentials';
import { Database } from '../database';
import { configuration } from '../loyalty/loyalty-config';
import { commercialToday } from '../platform/commercial-period';
import { MARKETING_NOTICE } from './consumer-input';

export const CONSUMER_TRANSPORT = Symbol('CONSUMER_TRANSPORT');
const LINK_TTL = 15 * 60_000;

@Injectable()
export class ConsumerService {
  constructor(
    private readonly db: Database,
    @Inject(CONSUMER_TRANSPORT)
    private readonly transport: VerificationTransport,
  ) {}

  private async lockIdentity(tx: Prisma.TransactionClient, email: string) {
    await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtextextended(${`consumer:${digest(email)}`}, 0))`;
  }

  private async applicableProgram(
    tx: Prisma.TransactionClient,
    id: string,
    lock = false,
  ) {
    if (lock) {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT program.id FROM loyalty_programs AS program
        JOIN tenants AS tenant ON tenant.id = program.tenant_id
        WHERE program.id = ${id}::uuid AND tenant.status = 'active'
        FOR SHARE OF program, tenant
      `;
      if (!rows.length) return null;
    }
    const program = await tx.loyaltyProgram.findFirst({
      where: { id, tenant: { status: 'active' } },
      select: {
        id: true,
        engine: true,
        tenantId: true,
        versions: {
          where: { publishedAt: { not: null } },
          orderBy: { number: 'desc' },
          take: 1,
        },
      },
    });
    const version = program?.versions[0];
    if (!program || !version) return null;
    const today = commercialToday();
    const cutoff = new Date(today);
    cutoff.setUTCDate(cutoff.getUTCDate() - 14);
    const rights = await tx.$queryRaw<{ allowed: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM subscriptions AS subscription
        WHERE subscription.tenant_id = ${program.tenantId}::uuid
          AND subscription.cancelled_at IS NULL
          AND subscription.starts_on <= ${today.toISOString().slice(0, 10)}::date
          AND subscription.ends_on > ${cutoff.toISOString().slice(0, 10)}::date
          AND subscription.amount_minor = COALESCE((
            SELECT SUM(payment.amount_minor) FROM manual_payments AS payment
            WHERE payment.tenant_id = subscription.tenant_id
              AND payment.subscription_id = subscription.id
              AND payment.voided_at IS NULL
          ), 0)
      ) AS allowed
    `;
    return rights[0]?.allowed ? { program, version } : null;
  }

  async publicProgram(id: string) {
    const current = await this.applicableProgram(this.db, id);
    if (!current) throw new NotFoundException('Programme indisponible.');
    const { program, version } = current;
    const { name, description } = configuration(
      version.configuration,
      program.engine,
    );
    return { id, name, description, engine: program.engine };
  }

  async requestLink(email: string, marketing: boolean, programId?: string) {
    const token = newToken();
    const purpose = programId ? 'enroll' : 'recover';
    const delivery = await this.db.$transaction(async (tx) => {
      await this.lockIdentity(tx, email);
      const program = programId
        ? await this.applicableProgram(tx, programId)
        : null;
      if (programId && !program) return null;
      const now = new Date();
      const scope = { email, purpose, programId: programId ?? null };
      await tx.consumerLink.updateMany({
        where: {
          ...scope,
          revokedAt: null,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });
      const expiresAt = new Date(now.getTime() + LINK_TTL);
      await tx.consumerLink.create({
        data: {
          ...scope,
          tenantId: program?.program.tenantId,
          marketing,
          tokenHash: digest(token),
          requestedAt: now,
          expiresAt,
        },
      });
      if (
        !programId &&
        !(await tx.consumer.findUnique({
          where: { email },
          select: { id: true },
        }))
      )
        return null;
      return expiresAt;
    });
    if (delivery) {
      void Promise.resolve()
        .then(() =>
          this.transport.sendVerification({
            email,
            token,
            expiresAt: delivery,
            consumer: { programId },
          }),
        )
        .catch(() => undefined);
    }
  }

  async confirm(token: string, prior?: string, programId?: string) {
    const tokenHash = digest(token);
    const scope = {
      tokenHash,
      purpose: programId ? 'enroll' : 'recover',
      programId: programId ?? null,
    };
    const initial = await this.db.consumerLink.findFirst({
      where: scope,
      select: { email: true },
    });
    if (!initial) throw new UnauthorizedException('Lien invalide.');
    const sessionToken = newToken();
    await this.db.$transaction(async (tx) => {
      await this.lockIdentity(tx, initial.email);
      const link = await tx.consumerLink.findFirst({ where: scope });
      if (!link || link.revokedAt)
        throw new UnauthorizedException('Lien invalide ou remplacé.');
      if (link.consumedAt)
        throw new HttpException('Ce lien a déjà été utilisé.', 409);
      if (link.expiresAt <= new Date())
        throw new HttpException('Ce lien a expiré.', 410);

      let consumer = await tx.consumer.findUnique({
        where: { email: link.email },
      });
      const existing =
        consumer && programId
          ? await tx.consumerEnrollment.findUnique({
              where: {
                consumerId_programId: { consumerId: consumer.id, programId },
              },
              select: { id: true },
            })
          : null;
      const current =
        programId && !existing
          ? await this.applicableProgram(tx, programId, true)
          : null;
      if (
        programId &&
        !existing &&
        (!current || current.program.tenantId !== link.tenantId)
      )
        throw new NotFoundException('Programme indisponible.');
      if (!programId && !consumer)
        throw new UnauthorizedException('Lien invalide.');

      const now = new Date();
      const claimed = await tx.consumerLink.updateMany({
        where: {
          id: link.id,
          consumedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (!claimed.count) throw new HttpException('Ce lien a expiré.', 410);
      consumer ??= await tx.consumer.create({
        data: { email: link.email, verifiedAt: now },
      });
      if (current) {
        await tx.consumerEnrollment.create({
          data: {
            consumerId: consumer.id,
            tenantId: current.program.tenantId,
            programId: current.program.id,
            versionId: current.version.id,
            joinedAt: now,
            ...(link.marketing && {
              consent: {
                create: {
                  linkId: link.id,
                  notice: MARKETING_NOTICE,
                  grantedAt: now,
                },
              },
            }),
          },
        });
      }
      if (prior)
        await tx.consumerSession.updateMany({
          where: { tokenHash: digest(prior), revokedAt: null },
          data: { revokedAt: now },
        });
      await tx.consumerSession.create({
        data: {
          consumerId: consumer.id,
          tokenHash: digest(sessionToken),
          createdAt: now,
          expiresAt: new Date(now.getTime() + SESSION_TTL * 1000),
        },
      });
    });
    return sessionToken;
  }

  async session(token?: string) {
    if (!token)
      throw new UnauthorizedException('Session consommateur requise.');
    const session = await this.db.consumerSession.findFirst({
      where: {
        tokenHash: digest(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        consumer: { select: { id: true, email: true } },
        expiresAt: true,
      },
    });
    if (!session)
      throw new UnauthorizedException('Session consommateur requise.');
    return session;
  }

  async enrollments(token?: string) {
    const { consumer } = await this.session(token);
    const rows = await this.db.consumerEnrollment.findMany({
      where: { consumerId: consumer.id },
      orderBy: [{ joinedAt: 'desc' }, { id: 'asc' }],
      include: {
        version: { include: { program: { select: { engine: true } } } },
      },
    });
    return rows.map(({ id, status, joinedAt, programId, version }) => {
      const { name } = configuration(
        version.configuration,
        version.program.engine,
      );
      return {
        id,
        status,
        joinedAt,
        programId,
        name,
        version: { id: version.id, number: version.number },
      };
    });
  }

  async logout(token?: string) {
    if (token)
      await this.db.consumerSession.updateMany({
        where: { tokenHash: digest(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }
}
