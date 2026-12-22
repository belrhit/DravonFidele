import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { authError } from './auth/auth-errors';
import { AuthModule } from './auth/auth.module';
import type { VerificationTransport } from './auth/auth-settings';
import type { ApiConfig } from './config';
import { ConsumerModule } from './consumer/consumer.module';
import { HealthController } from './health.controller';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { PlatformModule } from './platform/platform.module';

@Module({ controllers: [HealthController] })
class AppModule {}

export async function createApp(
  config: ApiConfig,
  databaseUrl?: string,
  auth: {
    secureCookie?: boolean;
    transport?: VerificationTransport;
    platformLocal?: boolean;
  } = {},
) {
  const authModule = databaseUrl
    ? AuthModule.register(
        databaseUrl,
        { origin: config.webOrigin, secureCookie: auth.secureCookie ?? false },
        auth.transport ?? { sendVerification: async () => undefined },
      )
    : undefined;
  const module = {
    module: AppModule,
    imports: authModule
      ? [
          PlatformModule.register(authModule, auth.platformLocal === true),
          LoyaltyModule.register(authModule),
          ConsumerModule.register(authModule, auth.transport),
        ]
      : [],
  };
  const app = await NestFactory.create<NestExpressApplication>(module, {
    abortOnError: false,
    bodyParser: false,
  });
  app.setGlobalPrefix('v1');
  app.enableCors({
    origin: [config.webOrigin],
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type'],
    credentials: true,
  });
  app.useBodyParser('json', { limit: '16kb', inflate: false });
  app.use(
    (
      error: { status?: number },
      _req: IncomingMessage,
      res: ServerResponse,
      next: (error: Error) => void,
    ) => {
      if (res.headersSent) return next(new Error('Requête invalide.'));
      authError(res, error.status === 413 ? 413 : 400);
    },
  );
  return app;
}
