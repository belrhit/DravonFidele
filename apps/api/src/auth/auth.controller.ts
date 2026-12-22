import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AuthErrors } from './auth-errors';
import {
  readSessionCookie,
  sessionCookie,
  validateRequest,
  type AuthRequest,
} from './auth-http';
import {
  loginInput,
  logoutInput,
  registerInput,
  verificationInput,
} from './auth-input';
import { AuthRate } from './auth-rate';
import { AuthService } from './auth.service';

export const AUTH_HTTP_CONFIG = Symbol('AUTH_HTTP_CONFIG');
export interface AuthHttpConfig {
  origin: string;
  secureCookie: boolean;
}

@Controller('auth')
@UseFilters(AuthErrors)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly rate: AuthRate,
    @Inject(AUTH_HTTP_CONFIG) private readonly config: AuthHttpConfig,
  ) {}

  private check(req: AuthRequest, action?: string, limit = 20) {
    validateRequest(req, this.config.origin);
    if (action)
      this.rate.take(action, req.socket.remoteAddress ?? 'unknown', limit);
  }

  @Post('register')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  async register(@Req() req: AuthRequest, @Body() body: unknown) {
    this.check(req, 'register', 10);
    await this.auth.register(registerInput(body));
    return { status: 'accepted' };
  }

  @Post('login')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async login(
    @Req() req: AuthRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    this.check(req, 'login');
    const { email, password } = loginInput(body);
    this.rate.take('login-email', email, 8);
    const token = await this.auth.login(
      email,
      password,
      readSessionCookie(req, this.config.secureCookie),
    );
    res.setHeader('Set-Cookie', sessionCookie(this.config.secureCookie, token));
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: AuthRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    this.check(req);
    logoutInput(body);
    await this.auth.logout(readSessionCookie(req, this.config.secureCookie));
    res.setHeader('Set-Cookie', sessionCookie(this.config.secureCookie));
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthRequest) {
    this.check(req);
    return this.auth.session(readSessionCookie(req, this.config.secureCookie));
  }

  @Post('verify-email')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async verify(@Req() req: AuthRequest, @Body() body: unknown) {
    this.check(req, 'verify-email');
    await this.auth.verifyEmail(verificationInput(body));
  }
}
