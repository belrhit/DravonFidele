import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Database } from '../database';
import { Prisma } from '../../generated/prisma';
import {
  SESSION_TTL,
  VERIFICATION_TTL,
  type VerificationTransport,
} from './auth-settings';
import { checkPassword, digest, hashPassword, newToken } from './credentials';
import type { registerInput } from './auth-input';

@Injectable()
export class AuthService {
  private pendingKdf = 0;

  constructor(
    private readonly db: Database,
    private readonly mail: VerificationTransport,
  ) {}

  private async withKdf<T>(operation: () => Promise<T>) {
    if (this.pendingKdf >= 4)
      throw new HttpException('Réessayez plus tard.', 429);
    this.pendingKdf += 1;
    try {
      return await operation();
    } finally {
      this.pendingKdf -= 1;
    }
  }

  async register(input: ReturnType<typeof registerInput>) {
    const passwordHash = await this.withKdf(() => hashPassword(input.password));
    const token = newToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL * 1000);

    try {
      await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            emailNormalized: input.email,
            passwordHash,
            status: 'active',
          },
          select: { id: true },
        });
        const tenant = await tx.tenant.create({
          data: {
            legalName: input.legalName,
            slug: `tenant-${randomUUID()}`,
            timezone: input.timezone,
            defaultLocale: input.locale,
            status: 'active',
          },
          select: { id: true },
        });
        await tx.tenantMembership.create({
          data: {
            tenantId: tenant.id,
            userId: user.id,
            role: 'owner',
            status: 'active',
            joinedAt: now,
          },
          select: { userId: true },
        });
        await tx.emailVerificationToken.create({
          data: { userId: user.id, tokenHash: digest(token), expiresAt },
          select: { id: true },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        Array.isArray(error.meta?.target) &&
        error.meta.target.includes('email_normalized')
      )
        return;
      throw error;
    }

    // Keep registration's public outcome independent from delivery.
    void Promise.resolve()
      .then(() =>
        this.mail.sendVerification({ email: input.email, token, expiresAt }),
      )
      .catch(() => undefined);
  }

  async login(email: string, password: string, prior?: string) {
    const user = await this.db.user.findUnique({
      where: { emailNormalized: email },
      select: { id: true, status: true, passwordHash: true },
    });
    const valid = await this.withKdf(() =>
      checkPassword(password, user?.passwordHash ?? null),
    );
    if (!valid || !user || user.status !== 'active')
      throw new UnauthorizedException('Identifiants invalides.');

    const token = newToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL * 1000);
    await this.db.$transaction(async (tx) => {
      // Serialize session issuance with a password reset on the same user row.
      const current = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users
        WHERE id = ${user.id}::uuid AND status = 'active' AND password_hash = ${user.passwordHash}
        FOR SHARE
      `;
      if (!current.length)
        throw new UnauthorizedException('Identifiants invalides.');
      if (prior)
        await tx.authSession.updateMany({
          where: { tokenHash: digest(prior), revokedAt: null },
          data: { revokedAt: now },
        });
      await tx.authSession.create({
        data: { userId: user.id, tokenHash: digest(token), expiresAt },
        select: { id: true },
      });
    });
    return token;
  }

  async logout(token?: string) {
    if (token)
      await this.db.authSession.updateMany({
        where: { tokenHash: digest(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }

  async resolveSession(token?: string) {
    if (!token) throw new UnauthorizedException('Session invalide.');
    const session = await this.db.authSession.findFirst({
      where: {
        tokenHash: digest(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { status: 'active' },
      },
      select: {
        expiresAt: true,
        user: {
          select: { id: true, emailNormalized: true, emailVerifiedAt: true },
        },
      },
    });
    if (!session) throw new UnauthorizedException('Session invalide.');
    return session;
  }

  async session(token?: string) {
    const { user, expiresAt } = await this.resolveSession(token);
    const memberships = user.emailVerifiedAt
      ? await this.db.tenantMembership.findMany({
          where: {
            userId: user.id,
            status: 'active',
            tenant: { status: 'active' },
          },
          select: {
            tenantId: true,
            role: true,
            tenant: { select: { legalName: true } },
          },
          orderBy: { tenantId: 'asc' },
        })
      : [];
    return {
      user: {
        id: user.id,
        email: user.emailNormalized,
        emailVerified: user.emailVerifiedAt !== null,
      },
      expiresAt,
      memberships: memberships.map(({ tenantId, role, tenant }) => ({
        tenantId,
        role,
        legalName: tenant.legalName,
      })),
    };
  }

  async verifyEmail(token: string) {
    const tokenHash = digest(token);
    await this.db.$transaction(async (tx) => {
      const now = new Date();
      const changed = await tx.emailVerificationToken.updateMany({
        where: {
          tokenHash,
          expiresAt: { gt: now },
          consumedAt: null,
          user: { status: 'active' },
        },
        data: { consumedAt: now },
      });
      if (changed.count !== 1)
        throw new BadRequestException('Jeton de vérification invalide.');
      const row = await tx.emailVerificationToken.findUniqueOrThrow({
        where: { tokenHash },
        select: { userId: true },
      });
      await tx.user.updateMany({
        where: { id: row.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
    });
  }
}
