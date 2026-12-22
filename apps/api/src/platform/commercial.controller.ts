import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  body,
  commercialList,
  noQuery,
  paymentInput,
  planInput,
  reasonInput,
  statusInput,
  subscriptionInput,
  uuid,
} from './commercial-input';
import { CommercialService } from './commercial.service';
import { PlatformErrors } from './platform.controller';
import {
  PlatformGuard,
  PlatformRead,
  type PlatformRequest,
} from './platform.guard';

@Controller('platform')
@UseFilters(PlatformErrors)
@UseGuards(PlatformGuard)
export class CommercialController {
  constructor(private readonly service: CommercialService) {}

  @Get('tenants/:tenantId')
  @PlatformRead('read_tenant')
  @Header('Cache-Control', 'no-store')
  tenant(@Req() req: PlatformRequest, @Param() params: Record<string, string>) {
    return this.service.read(
      'read_tenant',
      req.platformActor.id,
      { tenantId: params.tenantId },
      async () => {
        const tenantId = uuid(params.tenantId);
        noQuery(req.query);
        return this.service.tenant(tenantId);
      },
    );
  }

  @Get('tenants/:tenantId/status-history')
  @PlatformRead('list_tenant_status')
  @Header('Cache-Control', 'no-store')
  tenantHistory(
    @Req() req: PlatformRequest,
    @Param() params: Record<string, string>,
  ) {
    return this.service.read(
      'list_tenant_status',
      req.platformActor.id,
      { tenantId: params.tenantId },
      async () => {
        const tenantId = uuid(params.tenantId);

        return this.service.tenantHistory(tenantId, commercialList(req.query));
      },
    );
  }

  @Get('tenants/:tenantId/audit')
  @PlatformRead('list_tenant_audit')
  @Header('Cache-Control', 'no-store')
  tenantAudit(
    @Req() req: PlatformRequest,
    @Param() params: Record<string, string>,
  ) {
    return this.service.read(
      'list_tenant_audit',
      req.platformActor.id,
      { tenantId: params.tenantId },
      async () => {
        const tenantId = uuid(params.tenantId);

        return this.service.tenantAudit(tenantId, commercialList(req.query));
      },
    );
  }

  @Get('plans')
  @PlatformRead('list_plans')
  @Header('Cache-Control', 'no-store')
  plans(@Req() req: PlatformRequest) {
    return this.service.read(
      'list_plans',
      req.platformActor.id,
      {},
      async () => {
        return this.service.plans(commercialList(req.query));
      },
    );
  }

  @Get('tenants/:tenantId/subscriptions')
  @PlatformRead('list_subscriptions')
  @Header('Cache-Control', 'no-store')
  subscriptions(
    @Req() req: PlatformRequest,
    @Param() params: Record<string, string>,
  ) {
    return this.service.read(
      'list_subscriptions',
      req.platformActor.id,
      { tenantId: params.tenantId },
      async () => {
        const tenantId = uuid(params.tenantId);

        return this.service.subscriptions(tenantId, commercialList(req.query));
      },
    );
  }

  @Get('tenants/:tenantId/subscriptions/:subscriptionId')
  @PlatformRead('read_subscription')
  @Header('Cache-Control', 'no-store')
  subscription(
    @Req() req: PlatformRequest,
    @Param() params: Record<string, string>,
  ) {
    return this.service.read(
      'read_subscription',
      req.platformActor.id,
      { tenantId: params.tenantId, resourceId: params.subscriptionId },
      async () => {
        const tenantId = uuid(params.tenantId);
        const subscriptionId = uuid(params.subscriptionId);
        noQuery(req.query);
        return this.service.subscription(tenantId, subscriptionId);
      },
    );
  }

  @Get('tenants/:tenantId/subscriptions/:subscriptionId/payments')
  @PlatformRead('list_payments')
  @Header('Cache-Control', 'no-store')
  payments(
    @Req() req: PlatformRequest,
    @Param() params: Record<string, string>,
  ) {
    return this.service.read(
      'list_payments',
      req.platformActor.id,
      { tenantId: params.tenantId, resourceId: params.subscriptionId },
      async () => {
        const tenantId = uuid(params.tenantId);
        const subscriptionId = uuid(params.subscriptionId);

        return this.service.payments(
          tenantId,
          subscriptionId,
          commercialList(req.query),
        );
      },
    );
  }

  @Post('tenants/:tenantId/status')
  @PlatformRead('change_tenant_status')
  @Header('Cache-Control', 'no-store')
  changeStatus(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('change_tenant_status', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const input = statusInput(raw);
      return this.service.mutate(
        'change_tenant_status',
        actorId,
        (tx) => this.service.changeStatus(tx, tenantId, actorId, input),
        tenantId,
      );
    });
  }

  @Post('plans')
  @PlatformRead('create_plan')
  @Header('Cache-Control', 'no-store')
  createPlan(@Req() req: PlatformRequest, @Body() raw: unknown) {
    const actorId = req.platformActor.id;
    return this.service.command('create_plan', actorId, () => {
      const input = planInput(raw, true);
      return this.service.mutate('create_plan', actorId, (tx) =>
        this.service.savePlan(tx, input),
      );
    });
  }

  @Post('plans/:planId/update')
  @PlatformRead('change_plan')
  @Header('Cache-Control', 'no-store')
  updatePlan(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('change_plan', actorId, () => {
      const planId = uuid(params.planId);
      const input = planInput(raw, false);
      return this.service.mutate('change_plan', actorId, (tx) =>
        this.service.savePlan(tx, input, planId),
      );
    });
  }

  @Post('plans/:planId/archive')
  @PlatformRead('archive_plan')
  @Header('Cache-Control', 'no-store')
  archivePlan(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('archive_plan', actorId, () => {
      const planId = uuid(params.planId);
      body(raw, []);
      return this.service.mutate('archive_plan', actorId, (tx) =>
        this.service.archivePlan(tx, planId),
      );
    });
  }

  @Post('tenants/:tenantId/subscriptions')
  @PlatformRead('create_subscription')
  @Header('Cache-Control', 'no-store')
  subscribe(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('create_subscription', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const input = subscriptionInput(raw);
      return this.service.mutate(
        'create_subscription',
        actorId,
        (tx) => this.service.subscribe(tx, tenantId, actorId, input),
        tenantId,
        { key: input.key, input: input },
      );
    });
  }

  @Post('tenants/:tenantId/subscriptions/:subscriptionId/renew')
  @PlatformRead('renew_subscription')
  @Header('Cache-Control', 'no-store')
  renew(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('renew_subscription', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const subscriptionId = uuid(params.subscriptionId);
      const input = subscriptionInput(raw);
      return this.service.mutate(
        'renew_subscription',
        actorId,
        (tx) =>
          this.service.subscribe(tx, tenantId, actorId, input, subscriptionId),
        tenantId,
        { key: input.key, input: { ...input, subscriptionId } },
      );
    });
  }

  @Post('tenants/:tenantId/subscriptions/:subscriptionId/cancel')
  @PlatformRead('cancel_subscription')
  @Header('Cache-Control', 'no-store')
  cancel(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('cancel_subscription', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const subscriptionId = uuid(params.subscriptionId);
      const input = reasonInput(raw);
      return this.service.mutate(
        'cancel_subscription',
        actorId,
        (tx) =>
          this.service.cancel(tx, tenantId, subscriptionId, actorId, input),
        tenantId,
        { key: input.key, input: { ...input, subscriptionId } },
      );
    });
  }

  @Post('tenants/:tenantId/subscriptions/:subscriptionId/payments')
  @PlatformRead('record_payment')
  @Header('Cache-Control', 'no-store')
  recordPayment(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('record_payment', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const subscriptionId = uuid(params.subscriptionId);
      const input = paymentInput(raw);
      return this.service.mutate(
        'record_payment',
        actorId,
        (tx) =>
          this.service.recordPayment(
            tx,
            tenantId,
            subscriptionId,
            actorId,
            input,
          ),
        tenantId,
        { key: input.key, input: { ...input, subscriptionId } },
      );
    });
  }

  @Post(
    'tenants/:tenantId/subscriptions/:subscriptionId/payments/:paymentId/void',
  )
  @PlatformRead('void_payment')
  @Header('Cache-Control', 'no-store')
  voidPayment(
    @Req() req: PlatformRequest,
    @Body() raw: unknown,
    @Param() params: Record<string, string>,
  ) {
    const actorId = req.platformActor.id;
    return this.service.command('void_payment', actorId, () => {
      const tenantId = uuid(params.tenantId);
      const subscriptionId = uuid(params.subscriptionId);
      const paymentId = uuid(params.paymentId);
      const input = reasonInput(raw);
      return this.service.mutate(
        'void_payment',
        actorId,
        (tx) =>
          this.service.voidPayment(
            tx,
            tenantId,
            subscriptionId,
            paymentId,
            actorId,
            input,
          ),
        tenantId,
        { key: input.key, input: { ...input, subscriptionId, paymentId } },
      );
    });
  }
}
