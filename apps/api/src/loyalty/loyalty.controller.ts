import {
  Body,
  Catch,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  Param,
  Post,
  Req,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AUTH_HTTP_CONFIG, type AuthHttpConfig } from '../auth/auth.controller';
import { authError } from '../auth/auth-errors';
import {
  readSessionCookie,
  validateRequest,
  type AuthRequest,
} from '../auth/auth-http';
import { identifier, LoyaltyConfigurationError } from './loyalty-config';
import { LoyaltyService } from './loyalty.service';

@Catch(HttpException, LoyaltyConfigurationError)
class LoyaltyErrors implements ExceptionFilter {
  catch(error: HttpException | LoyaltyConfigurationError, host: ArgumentsHost) {
    authError(
      host.switchToHttp().getResponse<ServerResponse>(),
      error instanceof HttpException ? error.getStatus() : 400,
      error.message,
    );
  }
}

@Controller('tenants/:tenantId/loyalty')
@UseFilters(LoyaltyErrors)
export class LoyaltyController {
  constructor(
    private readonly service: LoyaltyService,
    @Inject(AUTH_HTTP_CONFIG) private readonly config: AuthHttpConfig,
  ) {}

  private scope(req: AuthRequest, tenantId: string) {
    validateRequest(req, this.config.origin);
    return this.service.authorize(
      readSessionCookie(req, this.config.secureCookie),
      tenantId,
    );
  }

  @Header('Cache-Control', 'no-store')
  @Get('locations')
  async locations(@Req() req: AuthRequest, @Param('tenantId') tenant: string) {
    return this.service.locations(await this.scope(req, tenant));
  }

  @Header('Cache-Control', 'no-store')
  @Get('programs')
  async list(@Req() req: AuthRequest, @Param('tenantId') tenant: string) {
    return this.service.list(await this.scope(req, tenant));
  }

  @Header('Cache-Control', 'no-store')
  @Post('programs')
  async create(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Body() body: unknown,
  ) {
    return this.service.create(await this.scope(req, tenant), body);
  }

  @Header('Cache-Control', 'no-store')
  @Get('programs/:programId')
  async detail(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
  ) {
    return this.service.detail(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
    );
  }

  @Header('Cache-Control', 'no-store')
  @Get('programs/:programId/versions')
  async versions(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
  ) {
    return this.service.versions(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
    );
  }

  @Header('Cache-Control', 'no-store')
  @Get('programs/:programId/versions/:versionId')
  async published(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
  ) {
    return this.service.published(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
    );
  }

  @Header('Cache-Control', 'no-store')
  @Get('programs/:programId/versions/:versionId/rewards')
  async rewards(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
  ) {
    return this.service.rewards(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
    );
  }

  @Header('Cache-Control', 'no-store')
  @Post('programs/:programId/versions/:versionId/edit')
  @HttpCode(200)
  async edit(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
    @Body() body: unknown,
  ) {
    return this.service.edit(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
      body,
    );
  }

  @Header('Cache-Control', 'no-store')
  @Post('programs/:programId/versions/:versionId/validate')
  @HttpCode(200)
  async validate(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
    @Body() body: unknown,
  ) {
    return this.service.validate(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
      body,
    );
  }

  @Header('Cache-Control', 'no-store')
  @Post('programs/:programId/versions/:versionId/publish')
  @HttpCode(200)
  async publish(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
    @Body() body: unknown,
  ) {
    return this.service.publish(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
      body,
    );
  }

  @Header('Cache-Control', 'no-store')
  @Post('programs/:programId/versions/:versionId/derive')
  async derive(
    @Req() req: AuthRequest,
    @Param('tenantId') tenant: string,
    @Param('programId') program: string,
    @Param('versionId') version: string,
    @Body() body: unknown,
  ) {
    return this.service.derive(
      await this.scope(req, tenant),
      identifier(program, 'programId'),
      identifier(version, 'versionId'),
      body,
    );
  }
}
