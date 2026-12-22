import {
  BadRequestException,
  Catch,
  Controller,
  Get,
  Header,
  HttpException,
  Req,
  UseFilters,
  UseGuards,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { authError } from '../auth/auth-errors';
import { Database } from '../database';
import { PlatformAudit } from './platform-audit';
import {
  PlatformGuard,
  PlatformRead,
  type PlatformRequest,
} from './platform.guard';
import { tenantListQuery } from './platform-query';

@Catch()
export class PlatformErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const message =
      status === 403
        ? 'Accès plateforme refusé.'
        : status === 400
          ? 'Paramètres invalides.'
          : status === 404
            ? 'Ressource introuvable.'
            : status === 409
              ? 'Opération incompatible avec l’état actuel.'
              : undefined;
    authError(
      host.switchToHttp().getResponse<ServerResponse>(),
      status,
      message,
    );
  }
}

@Controller('platform')
@UseFilters(PlatformErrors)
@UseGuards(PlatformGuard)
export class PlatformController {
  constructor(
    private readonly db: Database,
    private readonly audit: PlatformAudit,
  ) {}

  @Get('me')
  @PlatformRead('read_identity')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: PlatformRequest) {
    return this.audit.read('read_identity', req.platformActor.id, async () => {
      if (Object.keys(req.query).length) throw new BadRequestException();
      return {
        user: req.platformActor,
        permission: 'platform_admin',
        assurance: 'local_password_verified_email',
      };
    });
  }

  @Get('tenants')
  @PlatformRead('list_tenants')
  @Header('Cache-Control', 'no-store')
  tenants(@Req() req: PlatformRequest) {
    return this.audit.read('list_tenants', req.platformActor.id, async () => {
      const { offset, limit, status } = tenantListQuery(req.query);
      const rows = await this.db.tenant.findMany({
        where: { status },
        select: {
          id: true,
          legalName: true,
          slug: true,
          status: true,
          timezone: true,
          defaultLocale: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit + 1,
      });
      return {
        items: rows.slice(0, limit),
        limit,
        offset,
        nextOffset:
          rows.length > limit && offset + limit <= 10_000
            ? offset + limit
            : null,
      };
    });
  }
}
