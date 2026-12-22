import { Module, type DynamicModule } from '@nestjs/common';
import { Database } from '../database';
import {
  AUTH_HTTP_CONFIG,
  AuthController,
  type AuthHttpConfig,
} from './auth.controller';
import { AuthRate } from './auth-rate';
import { AuthService } from './auth.service';
import type { VerificationTransport } from './auth-settings';

@Module({ controllers: [AuthController], providers: [AuthRate] })
export class AuthModule {
  static register(
    url: string,
    config: AuthHttpConfig,
    transport: VerificationTransport,
  ): DynamicModule {
    return {
      module: AuthModule,
      providers: [
        { provide: Database, useFactory: () => new Database(url) },
        { provide: AUTH_HTTP_CONFIG, useValue: config },
        {
          provide: AuthService,
          inject: [Database],
          useFactory: (db: Database) => new AuthService(db, transport),
        },
      ],
      exports: [Database, AuthService, AUTH_HTTP_CONFIG, AuthRate],
    };
  }
}
