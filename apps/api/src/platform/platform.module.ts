import { Module, type DynamicModule } from '@nestjs/common';
import { CommercialController } from './commercial.controller';
import { CommercialService } from './commercial.service';
import { PlatformAudit } from './platform-audit';
import { PlatformController } from './platform.controller';
import { PLATFORM_LOCAL, PlatformGuard } from './platform.guard';

@Module({
  controllers: [PlatformController, CommercialController],
  providers: [PlatformAudit, PlatformGuard, CommercialService],
})
export class PlatformModule {
  static register(auth: DynamicModule, localEnabled: boolean): DynamicModule {
    return {
      module: PlatformModule,
      imports: [auth],
      providers: [{ provide: PLATFORM_LOCAL, useValue: localEnabled }],
    };
  }
}
