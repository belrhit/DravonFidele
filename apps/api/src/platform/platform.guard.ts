import {
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformAction } from '../../generated/prisma';
import { AUTH_HTTP_CONFIG, type AuthHttpConfig } from '../auth/auth.controller';
import {
  readSessionCookie,
  validateOrigin,
  validateRequest,
  type AuthRequest,
} from '../auth/auth-http';
import { AuthRate } from '../auth/auth-rate';
import { AuthService } from '../auth/auth.service';
import { Database } from '../database';
import { PlatformAudit, platformFailure } from './platform-audit';

export const PLATFORM_LOCAL = Symbol('PLATFORM_LOCAL');
export const PlatformRead =
  Reflector.createDecorator<Exclude<PlatformAction, 'provision' | 'recover'>>();

export interface PlatformRequest extends AuthRequest {
  platformActor: { id: string; email: string };
}

@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(
    @Inject(PLATFORM_LOCAL) private readonly localEnabled: boolean,
    @Inject(AUTH_HTTP_CONFIG) private readonly config: AuthHttpConfig,
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly db: Database,
    private readonly audit: PlatformAudit,
    private readonly rate: AuthRate,
  ) {}

  async canActivate(context: ExecutionContext) {
    const action = this.reflector.get(PlatformRead, context.getHandler());
    if (!action) throw new ForbiddenException();
    const req = context.switchToHttp().getRequest<PlatformRequest>();
    let actorId: string | undefined;
    try {
      this.rate.take('platform-ip', req.socket.remoteAddress ?? 'unknown', 120);
      // Public deployments need an independently enforced MFA assurance first.
      if (!this.localEnabled || req.socket.remoteAddress !== '127.0.0.1')
        throw new ForbiddenException();
      if (req.method === 'POST') validateRequest(req, this.config.origin);
      else validateOrigin(req, this.config.origin);
      const { user } = await this.auth.resolveSession(
        readSessionCookie(req, this.config.secureCookie),
      );
      actorId = user.id;
      this.rate.take('platform-actor', actorId, 60);
      if (!user.emailVerifiedAt) throw new ForbiddenException();
      const allowed = await this.db.platformAdmin.findFirst({
        where: {
          userId: actorId,
          revokedAt: null,
          user: { memberships: { none: {} } },
        },
        select: { userId: true },
      });
      if (!allowed) throw new ForbiddenException();
      req.platformActor = { id: user.id, email: user.emailNormalized };
      return true;
    } catch (error) {
      // Bound audit pressure when the IP-wide limiter rejects excess traffic.
      if (!(
        error instanceof HttpException &&
        error.getStatus() === 429 &&
        !actorId
      )) {
        await this.audit.record({
          action,
          actorId,
          result: platformFailure(error),
        });
      }
      throw error;
    }
  }
}
