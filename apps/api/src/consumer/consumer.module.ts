import { Module, type DynamicModule } from '@nestjs/common';
import type { VerificationTransport } from '../auth/auth-settings';
import { ConsumerController } from './consumer.controller';
import { CONSUMER_TRANSPORT, ConsumerService } from './consumer.service';

@Module({ controllers: [ConsumerController], providers: [ConsumerService] })
export class ConsumerModule {
  static register(
    auth: DynamicModule,
    transport?: VerificationTransport,
  ): DynamicModule {
    return {
      module: ConsumerModule,
      imports: [auth],
      providers: [
        {
          provide: CONSUMER_TRANSPORT,
          useValue: transport ?? { sendVerification: async () => undefined },
        },
      ],
    };
  }
}
