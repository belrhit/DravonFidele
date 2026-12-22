import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PlatformAction } from '../../generated/prisma';
import { digest } from '../auth/credentials';
import { Database } from '../database';
import type {
  planInput,
  paymentInput,
  reasonInput,
  statusInput,
  subscriptionInput,
} from './commercial-input';
import {
  annualEnd,
  commercialToday,
  subscriptionView,
} from './commercial-period';
import {
  PlatformAudit,
  platformFailure,
  recordPlatformEvent,
} from './platform-audit';

type Tx = Prisma.TransactionClient;
type Scope = { tenantId?: string; resourceId?: string };
type Page = { limit: number; offset: number };
const newest = [{ createdAt: 'desc' }, { id: 'asc' }] as const;

function pagination({ limit, offset }: Page) {
  return { take: limit + 1, skip: offset, orderBy: [...newest] };
}

function pageResult<T>(items: T[], { limit, offset }: Page) {
  return {
    items: items.slice(0, limit),
    limit,
    offset,
    nextOffset:
      items.length > limit && offset + limit <= 10_000 ? offset + limit : null,
  };
}

function required<T>(row: T | null): T {
  if (!row) throw new NotFoundException();
  return row;
}

function paymentView<T extends { paidOn: Date }>(row: T) {
  return { ...row, paidOn: row.paidOn.toISOString().slice(0, 10) };
}

@Injectable()
export class CommercialService {
  constructor(
    private readonly db: Database,
    private readonly audit: PlatformAudit,
  ) {}

  async read<T>(
    action: PlatformAction,
    actorId: string,
    scope: Scope,
    work: () => Promise<T>,
  ) {
    let result: T;
    try {
      result = await work();
    } catch (error) {
      // Unknown path IDs are omitted from failed audit events.
      await this.audit.record({
        action,
        actorId,
        result: platformFailure(error),
      });
      throw error;
    }
    await this.audit.record({ action, actorId, ...scope, result: 'success' });
    return result;
  }

  async command<T>(
    action: PlatformAction,
    actorId: string,
    work: () => Promise<T>,
  ) {
    try {
      return await work();
    } catch (error) {
      const failure =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
          ? new ConflictException()
          : error;
      await this.audit.record({
        action,
        actorId,
        result: platformFailure(failure),
      });
      throw failure;
    }
  }

  async mutate(
    action: PlatformAction,
    actorId: string,
    work: (tx: Tx) => Promise<{ id: string }>,
    tenantId?: string,
    operation?: { key: string; input: object },
  ) {
    return this.db.$transaction(
      async (tx) => {
        if (tenantId) {
          // All writes that affect a subscription, its balance or its period share this lock.
          const rows = await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
          if (!rows.length) throw new NotFoundException();
        }
        const fingerprint =
          operation && digest(JSON.stringify([action, operation.input]));
        if (tenantId && operation) {
          const prior = await tx.commercialOperation.findUnique({
            where: { tenantId_key: { tenantId, key: operation.key } },
          });
          if (prior) {
            if (prior.fingerprint !== fingerprint)
              throw new ConflictException();
            await recordPlatformEvent(tx, {
              action,
              actorId,
              tenantId,
              resourceId: prior.resourceId,
              result: 'unchanged',
            });
            return { id: prior.resourceId };
          }
        }

        const result = await work(tx);
        if (tenantId && operation && fingerprint) {
          await tx.commercialOperation.create({
            data: {
              tenantId,
              key: operation.key,
              fingerprint,
              resourceId: result.id,
            },
          });
        }
        await recordPlatformEvent(tx, {
          action,
          actorId,
          tenantId,
          resourceId: result.id,
          result: 'success',
        });
        return { id: result.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async tenant(tenantId: string, tx: Tx = this.db) {
    return required(
      await tx.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          legalName: true,
          slug: true,
          status: true,
          timezone: true,
          defaultLocale: true,
          createdAt: true,
        },
      }),
    );
  }

  async tenantHistory(tenantId: string, page: Page) {
    await this.tenant(tenantId);
    return pageResult(
      await this.db.tenantStatusEvent.findMany({
        where: { tenantId },
        ...pagination(page),
      }),
      page,
    );
  }

  async tenantAudit(tenantId: string, page: Page) {
    await this.tenant(tenantId);
    return pageResult(
      await this.db.platformAuditEvent.findMany({
        where: { tenantId },
        select: {
          id: true,
          actorId: true,
          resourceId: true,
          action: true,
          result: true,
          createdAt: true,
        },
        ...pagination(page),
      }),
      page,
    );
  }

  async changeStatus(
    tx: Tx,
    tenantId: string,
    actorId: string,
    input: ReturnType<typeof statusInput>,
  ) {
    const tenant = await this.tenant(tenantId, tx);
    const previousStatus = {
      activate: 'inactive',
      suspend: 'active',
      reactivate: 'suspended',
    }[input.operation];
    if (tenant.status !== previousStatus) throw new ConflictException();
    const status = input.operation === 'suspend' ? 'suspended' : 'active';
    await tx.tenant.update({
      where: { id: tenantId },
      data: { status },
      select: { id: true },
    });
    return tx.tenantStatusEvent.create({
      data: { tenantId, actorId, previousStatus, status, reason: input.reason },
    });
  }

  async plans(page: Page) {
    return pageResult(
      await this.db.subscriptionPlan.findMany(pagination(page)),
      page,
    );
  }

  async savePlan(tx: Tx, input: ReturnType<typeof planInput>, id?: string) {
    const { code, ...data } = input;
    if (!id && code)
      return tx.subscriptionPlan.create({ data: { ...data, code } });
    if (!id) throw new BadRequestException();
    await this.lockPlan(tx, id);
    return tx.subscriptionPlan.update({ where: { id }, data });
  }

  private async lockPlan(tx: Tx, id: string) {
    const [plan] = await tx.$queryRaw<
      {
        id: string;
        amountMinor: number;
        currency: string;
        archivedAt: Date | null;
      }[]
    >`
      SELECT id, annual_price_minor AS "amountMinor", currency, archived_at AS "archivedAt"
      FROM subscription_plans WHERE id = ${id}::uuid FOR UPDATE`;
    const current = required(plan ?? null);
    if (current.archivedAt) throw new ConflictException();
    return current;
  }

  async archivePlan(tx: Tx, id: string) {
    await this.lockPlan(tx, id);
    return tx.subscriptionPlan.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
  }

  private async scopedSubscription(tx: Tx, tenantId: string, id: string) {
    return required(
      await tx.subscription.findUnique({
        where: { tenantId_id: { tenantId, id } },
      }),
    );
  }

  private async paid(tx: Tx, tenantId: string, subscriptionId: string) {
    const result = await tx.manualPayment.aggregate({
      where: { tenantId, subscriptionId, voidedAt: null },
      _sum: { amountMinor: true },
    });
    return result._sum.amountMinor ?? 0;
  }

  async subscriptions(tenantId: string, page: Page) {
    return this.db.$transaction(
      async (tx) => {
        await this.tenant(tenantId, tx);
        const rows = await tx.subscription.findMany({
          where: { tenantId },
          ...pagination(page),
        });
        const totals = await tx.manualPayment.groupBy({
          by: ['subscriptionId'],
          where: {
            tenantId,
            subscriptionId: { in: rows.map(({ id }) => id) },
            voidedAt: null,
          },
          _sum: { amountMinor: true },
        });
        const amounts = new Map(
          totals.map((total) => [total.subscriptionId, total._sum.amountMinor]),
        );
        const today = commercialToday();
        return pageResult(
          rows.map((row) =>
            subscriptionView(row, amounts.get(row.id) ?? 0, today),
          ),
          page,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async subscription(tenantId: string, id: string) {
    return this.db.$transaction(
      async (tx) => {
        const row = await this.scopedSubscription(tx, tenantId, id);
        return subscriptionView(row, await this.paid(tx, tenantId, id));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async subscribe(
    tx: Tx,
    tenantId: string,
    actorId: string,
    input: ReturnType<typeof subscriptionInput>,
    previousId?: string,
  ) {
    const { planId, startsOn } = input;
    const endsOn = annualEnd(startsOn);
    if (previousId) {
      const previous = await this.scopedSubscription(tx, tenantId, previousId);
      if (previous.cancelledAt || startsOn < previous.endsOn)
        throw new ConflictException();
    }
    const overlap = await tx.subscription.findFirst({
      where: {
        tenantId,
        cancelledAt: null,
        startsOn: { lt: endsOn },
        endsOn: { gt: startsOn },
      },
      select: { id: true },
    });
    if (overlap) throw new ConflictException();
    const { amountMinor, currency } = await this.lockPlan(tx, planId);
    return tx.subscription.create({
      data: {
        tenantId,
        planId,
        amountMinor,
        currency,
        startsOn,
        endsOn,
        previousId,
        createdById: actorId,
      },
      select: { id: true },
    });
  }

  async cancel(
    tx: Tx,
    tenantId: string,
    id: string,
    actorId: string,
    input: ReturnType<typeof reasonInput>,
  ) {
    const subscription = await this.scopedSubscription(tx, tenantId, id);
    if (subscription.cancelledAt) throw new ConflictException();
    return tx.subscription.update({
      where: { tenantId_id: { tenantId, id } },
      data: {
        cancelledAt: new Date(),
        cancelledById: actorId,
        cancellationReason: input.reason,
      },
      select: { id: true },
    });
  }

  async payments(tenantId: string, subscriptionId: string, page: Page) {
    await this.scopedSubscription(this.db, tenantId, subscriptionId);
    const rows = await this.db.manualPayment.findMany({
      where: { tenantId, subscriptionId },
      ...pagination(page),
    });
    return pageResult(rows.map(paymentView), page);
  }

  async recordPayment(
    tx: Tx,
    tenantId: string,
    subscriptionId: string,
    actorId: string,
    input: ReturnType<typeof paymentInput>,
  ) {
    const subscription = await this.scopedSubscription(
      tx,
      tenantId,
      subscriptionId,
    );
    const {
      amountMinor,
      currency,
      paidOn,
      method,
      methodDetail,
      externalReference,
      note,
    } = input;
    if (currency !== subscription.currency || paidOn > commercialToday())
      throw new BadRequestException();
    if (
      subscription.cancelledAt ||
      amountMinor >
        subscription.amountMinor -
          (await this.paid(tx, tenantId, subscriptionId))
    )
      throw new ConflictException();
    return tx.manualPayment.create({
      data: {
        tenantId,
        subscriptionId,
        amountMinor,
        currency,
        paidOn,
        method,
        methodDetail,
        externalReference,
        note,
        recordedById: actorId,
      },
      select: { id: true },
    });
  }

  async voidPayment(
    tx: Tx,
    tenantId: string,
    subscriptionId: string,
    id: string,
    actorId: string,
    input: ReturnType<typeof reasonInput>,
  ) {
    const payment = required(
      await tx.manualPayment.findFirst({
        where: { id, tenantId, subscriptionId },
      }),
    );
    if (payment.voidedAt) throw new ConflictException();
    return tx.manualPayment.update({
      where: { id, tenantId, subscriptionId },
      data: {
        voidedAt: new Date(),
        voidedById: actorId,
        voidReason: input.reason,
      },
      select: { id: true },
    });
  }
}
