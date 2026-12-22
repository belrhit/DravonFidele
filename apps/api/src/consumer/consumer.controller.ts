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
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AUTH_HTTP_CONFIG, type AuthHttpConfig } from '../auth/auth.controller';
import { authError } from '../auth/auth-errors';
import { validateRequest, type AuthRequest } from '../auth/auth-http';
import { AuthRate } from '../auth/auth-rate';
import { SESSION_TTL } from '../auth/auth-settings';
import {
  consumerCookie,
  linkConfirmation,
  linkRequest,
  logoutInput,
  writeConsumerCookie,
} from './consumer-input';
import { ConsumerService } from './consumer.service';

@Catch(HttpException)
class ConsumerErrors implements ExceptionFilter {
  catch(error: HttpException, host: ArgumentsHost) {
    authError(
      host.switchToHttp().getResponse<ServerResponse>(),
      error.getStatus(),
      error.message,
    );
  }
}

@Controller('consumer')
@UseFilters(ConsumerErrors)
export class ConsumerController {
  constructor(
    private readonly service: ConsumerService,
    private readonly rates: AuthRate,
    @Inject(AUTH_HTTP_CONFIG) private readonly config: AuthHttpConfig,
  ) {}

  private token(req: AuthRequest) {
    validateRequest(req, this.config.origin);
    return consumerCookie(req, this.config.secureCookie);
  }

  private async request(req: AuthRequest, body: unknown, program?: string) {
    this.token(req);
    this.rates.take(
      'consumer-link-ip',
      req.socket.remoteAddress ?? 'unknown',
      20,
    );
    const { email, marketing } = linkRequest(body, Boolean(program));
    this.rates.take('consumer-link-email', email, 5);
    await this.service.requestLink(email, marketing, program?.toLowerCase());
    return { status: 'accepted' };
  }

  private async confirm(
    req: AuthRequest,
    res: ServerResponse,
    body: unknown,
    program?: string,
  ) {
    const prior = this.token(req);
    this.rates.take(
      'consumer-confirm-ip',
      req.socket.remoteAddress ?? 'unknown',
      20,
    );
    const token = await this.service.confirm(
      linkConfirmation(body),
      prior,
      program?.toLowerCase(),
    );
    res.setHeader(
      'Set-Cookie',
      writeConsumerCookie(this.config.secureCookie, SESSION_TTL, token),
    );
  }

  @Get('programs/:programId')
  @Header('Cache-Control', 'no-store')
  program(
    @Req() req: AuthRequest,
    @Param('programId', ParseUUIDPipe) id: string,
  ) {
    this.token(req);
    return this.service.publicProgram(id.toLowerCase());
  }

  @Post('programs/:programId/enroll')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  enroll(
    @Req() req: AuthRequest,
    @Param('programId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.request(req, body, id);
  }

  @Post('programs/:programId/confirm')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  confirmEnrollment(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: ServerResponse,
    @Param('programId', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.confirm(req, res, body, id);
  }

  @Post('recover')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  recover(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.request(req, body);
  }

  @Post('recover/confirm')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  confirmRecovery(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body() body: unknown,
  ) {
    return this.confirm(req, res, body);
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  session(@Req() req: AuthRequest) {
    return this.service.session(this.token(req));
  }

  @Get('enrollments')
  @Header('Cache-Control', 'no-store')
  enrollments(@Req() req: AuthRequest) {
    return this.service.enrollments(this.token(req));
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body() body: unknown,
  ) {
    const token = this.token(req);
    logoutInput(body);
    await this.service.logout(token);
    res.setHeader(
      'Set-Cookie',
      writeConsumerCookie(this.config.secureCookie, 0),
    );
  }
}
