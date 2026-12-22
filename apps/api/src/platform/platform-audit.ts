import { HttpException, Injectable } from '@nestjs/common';
import type { PlatformAction, Prisma } from '../../generated/prisma';
import { Database } from '../database';

type AuditWrite = Pick<
  Prisma.PlatformAuditEventUncheckedCreateInput,
  | 'actorId'
  | 'targetId'
  | 'operatorUid'
  | 'action'
  | 'result'
  | 'tenantId'
  | 'resourceId'
>;

export async function recordPlatformEvent(
  db: Prisma.TransactionClient,
  event: AuditWrite,
) {
  await db.platformAuditEvent.create({ data: event, select: { id: true } });
}

export function platformFailure(error: unknown) {
  return error instanceof HttpException && error.getStatus() < 500
    ? 'denied'
    : 'error';
}

@Injectable()
export class PlatformAudit {
  constructor(private readonly db: Database) {}

  record(event: AuditWrite) {
    return recordPlatformEvent(this.db, event);
  }

  async read<T>(
    action: PlatformAction,
    actorId: string,
    work: () => Promise<T>,
  ) {
    let result: T;
    try {
      result = await work();
    } catch (error) {
      await this.record({ action, actorId, result: platformFailure(error) });
      throw error;
    }
    await this.record({ action, actorId, result: 'success' });
    return result;
  }
}
