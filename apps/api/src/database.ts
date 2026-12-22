import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma';

export class Database
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(url: string) {
    super({
      datasourceUrl: url,
      log: [],
      errorFormat: 'minimal',
    });
  }

  async onModuleInit() {
    try {
      await this.$connect();
      await this.$queryRaw`SELECT 1`;
    } catch {
      await this.$disconnect().catch(() => undefined);
      throw new Error(
        'Connexion PostgreSQL locale impossible. Vérifiez le service et .env.',
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
