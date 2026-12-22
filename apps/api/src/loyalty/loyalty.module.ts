import { Module, type DynamicModule } from '@nestjs/common';
import { LoyaltyController } from './loyalty.controller';
import { LoyaltyService } from './loyalty.service';

@Module({ controllers: [LoyaltyController], providers: [LoyaltyService] })
export class LoyaltyModule {
  static register(auth: DynamicModule): DynamicModule {
    return { module: LoyaltyModule, imports: [auth] };
  }
}
