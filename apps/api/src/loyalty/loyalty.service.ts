import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, type LoyaltyEngine } from '../../generated/prisma';
import { AuthService } from '../auth/auth.service';
import { Database } from '../database';
import { recordPlatformEvent } from '../platform/platform-audit';
import {
  configuration,
  engineInput,
  fields,
  identifier,
  invalid,
  readMaximumInteger,
  siteIds,
} from './loyalty-config';

const includeSites = { locations: { orderBy: { locationId: 'asc' } } } as const;
type Version = Prisma.LoyaltyVersionGetPayload<{
  include: typeof includeSites;
}>;
type Scope = { tenantId: string; actorId: string };

function versionView(version: Version) {
  const {
    id,
    number,
    revision,
    configuration,
    publishedAt,
    publisherId,
    locations,
  } = version;
  return {
    id,
    number,
    revision,
    configuration,
    publishedAt,
    publisherId,
    status: publishedAt ? 'PUBLISHED' : 'DRAFT',
    locationIds: locations.map((site) => site.locationId),
  };
}

function versionSummary(version: Version) {
  const { id, number, publishedAt, publisherId, status } = versionView(version);
  return { id, number, publishedAt, publisherId, status };
}

@Injectable()
export class LoyaltyService {
  private readonly maximum = readMaximumInteger(
    process.env.LOYALTY_CONFIGURATION_MAX_INTEGER,
  );

  constructor(
    private readonly db: Database,
    private readonly auth: AuthService,
  ) {}

  async authorize(
    token: string | undefined,
    requestedTenant: string,
  ): Promise<Scope> {
    const session = await this.auth.session(token);
    const tenantId = identifier(requestedTenant, 'tenantId');
    const membership = session.memberships.find(
      (item) => item.tenantId === tenantId && item.role === 'owner',
    );
    if (!membership)
      throw new ForbiddenException(
        'Droits de propriétaire requis pour cette entreprise.',
      );
    return { tenantId: membership.tenantId, actorId: session.user.id };
  }

  locations({ tenantId }: Scope) {
    return this.db.location.findMany({
      where: { tenantId, status: 'active' },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async list({ tenantId }: Scope) {
    const programs = await this.db.loyaltyProgram.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        versions: {
          orderBy: { number: 'desc' },
          take: 2,
          include: includeSites,
        },
      },
    });
    return programs.map((program) => {
      const published = program.versions.find((version) => version.publishedAt);
      const draft = program.versions.find((version) => !version.publishedAt);
      const current = published ?? draft;
      return {
        id: program.id,
        engine: program.engine,
        name: current
          ? configuration(current.configuration, program.engine).name
          : '',
        status: published ? 'PUBLISHED' : 'UNPUBLISHED',
        hasDraft: Boolean(draft),
      };
    });
  }

  async detail({ tenantId }: Scope, programId: string) {
    const program = await this.program(this.db, tenantId, programId);
    const versions = await this.versionsFor(tenantId, programId);
    const draft = versions.find((version) => !version.publishedAt);
    return {
      id: program.id,
      engine: program.engine,
      status: versions.some((version) => version.publishedAt)
        ? 'PUBLISHED'
        : 'UNPUBLISHED',
      draft: draft ? versionView(draft) : null,
      versions: versions
        .filter((version) => version.publishedAt)
        .map(versionSummary),
    };
  }

  async versions({ tenantId }: Scope, programId: string) {
    await this.program(this.db, tenantId, programId);
    return (await this.versionsFor(tenantId, programId))
      .filter((version) => version.publishedAt)
      .map(versionSummary);
  }

  async published({ tenantId }: Scope, programId: string, versionId: string) {
    return versionView(
      await this.version(this.db, tenantId, programId, versionId, true),
    );
  }

  async rewards(scope: Scope, programId: string, versionId: string) {
    const program = await this.program(this.db, scope.tenantId, programId);
    const version = await this.version(
      this.db,
      scope.tenantId,
      programId,
      versionId,
    );
    return configuration(version.configuration, program.engine).rewards;
  }

  create(scope: Scope, body: unknown) {
    const input = fields(body, 'requête', [
      'engine',
      'configuration',
      'locationIds',
    ]);
    const engine = engineInput(input.engine);
    const config = configuration(
      input.configuration,
      engine,
      false,
      this.maximum,
    );
    const locations = siteIds(input.locationIds);
    return this.db.$transaction(async (tx) => {
      await this.lockOwner(tx, scope);
      await this.checkSites(tx, scope.tenantId, locations, config);
      const program = await tx.loyaltyProgram.create({
        data: { tenantId: scope.tenantId, engine },
      });
      const draft = await this.createDraft(
        tx,
        scope.tenantId,
        program.id,
        1,
        config,
        locations,
      );
      await this.audit(tx, scope, draft.id, 'create_loyalty_program');
      return { id: program.id, engine, draft: versionView(draft) };
    });
  }

  edit(scope: Scope, programId: string, draftId: string, body: unknown) {
    return this.changeDraft(scope, programId, draftId, body, 'edit');
  }

  validate(scope: Scope, programId: string, draftId: string, body: unknown) {
    return this.changeDraft(scope, programId, draftId, body, 'validate');
  }

  publish(scope: Scope, programId: string, draftId: string, body: unknown) {
    return this.changeDraft(scope, programId, draftId, body, 'publish');
  }

  derive(scope: Scope, programId: string, versionId: string, body: unknown) {
    fields(body, 'requête', []);
    return this.db.$transaction(async (tx) => {
      const { tenantId } = scope;
      const program = await this.lockProgram(tx, scope, programId);
      const source = await this.version(
        tx,
        tenantId,
        programId,
        versionId,
        true,
      );
      if (
        await tx.loyaltyVersion.findFirst({
          where: { tenantId, programId, publishedAt: null },
          select: { id: true },
        })
      )
        throw new ConflictException(
          'Un brouillon existe déjà pour ce programme.',
        );
      const last = await tx.loyaltyVersion.aggregate({
        where: { tenantId, programId },
        _max: { number: true },
      });
      const draft = await this.createDraft(
        tx,
        tenantId,
        programId,
        (last._max.number ?? 0) + 1,
        configuration(source.configuration, program.engine),
        source.locations.map((site) => site.locationId),
      );
      await this.audit(tx, scope, draft.id, 'derive_loyalty_draft');
      return versionView(draft);
    });
  }

  private async changeDraft(
    scope: Scope,
    programId: string,
    draftId: string,
    body: unknown,
    action: 'edit' | 'validate' | 'publish',
  ) {
    const input = fields(
      body,
      'requête',
      action === 'edit'
        ? ['revision', 'configuration', 'locationIds']
        : ['revision'],
    );
    const revision = identifier(input.revision, 'revision');
    const { tenantId } = scope;
    return this.db.$transaction(async (tx) => {
      const program = await this.lockProgram(tx, scope, programId);
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM loyalty_versions
        WHERE tenant_id = ${tenantId}::uuid AND program_id = ${programId}::uuid
          AND id = ${draftId}::uuid
        FOR UPDATE
      `;
      if (!rows.length) throw new NotFoundException('Version introuvable.');
      const draft = await this.version(tx, tenantId, programId, draftId);
      if (draft.publishedAt || draft.revision !== revision)
        throw new ConflictException(
          'Ce brouillon a changé. Actualisez le programme.',
        );
      const config = configuration(
        action === 'edit' ? input.configuration : draft.configuration,
        program.engine,
        action !== 'edit',
        this.maximum,
      );
      const locations =
        action === 'edit'
          ? siteIds(input.locationIds)
          : draft.locations.map((site) => site.locationId);
      await this.checkSites(tx, tenantId, locations, config);
      if (action === 'validate') return { valid: true, revision };

      const where = { tenantId_id: { tenantId, id: draft.id } };
      if (action === 'edit') {
        await tx.loyaltyVersionLocation.deleteMany({
          where: { tenantId, versionId: draft.id },
        });
        await this.writeSites(tx, tenantId, draft.id, locations);
      }
      const updated = await tx.loyaltyVersion.update({
        where,
        data:
          action === 'edit'
            ? { configuration: config, revision: randomUUID() }
            : { publishedAt: new Date(), publisherId: scope.actorId },
        include: includeSites,
      });
      await this.audit(
        tx,
        scope,
        updated.id,
        action === 'edit' ? 'edit_loyalty_draft' : 'publish_loyalty_version',
      );
      return versionView(updated);
    });
  }

  private async program(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    const result = await tx.loyaltyProgram.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    if (!result) throw new NotFoundException('Programme introuvable.');
    return result;
  }

  private async lockOwner(
    tx: Prisma.TransactionClient,
    { tenantId, actorId }: Scope,
  ) {
    const rows = await tx.$queryRaw<{ user_id: string }[]>`
      SELECT membership.user_id
      FROM tenant_memberships AS membership
      JOIN tenants AS tenant ON tenant.id = membership.tenant_id
      JOIN users AS actor ON actor.id = membership.user_id
      WHERE membership.tenant_id = ${tenantId}::uuid
        AND membership.user_id = ${actorId}::uuid AND membership.role = 'owner'
        AND membership.status = 'active' AND tenant.status = 'active'
        AND actor.status = 'active' AND actor.email_verified_at IS NOT NULL
      FOR SHARE OF membership, tenant, actor
    `;
    if (!rows.length)
      throw new ForbiddenException(
        'Droits de propriétaire requis pour cette entreprise.',
      );
  }

  private async lockProgram(
    tx: Prisma.TransactionClient,
    scope: Scope,
    id: string,
  ) {
    await this.lockOwner(tx, scope);
    const rows = await tx.$queryRaw<{ engine: LoyaltyEngine }[]>`
      SELECT engine::text AS engine FROM loyalty_programs
      WHERE tenant_id = ${scope.tenantId}::uuid AND id = ${id}::uuid
      FOR UPDATE
    `;
    const program = rows[0];
    if (!program) throw new NotFoundException('Programme introuvable.');
    return program;
  }

  private versionsFor(tenantId: string, programId: string) {
    return this.db.loyaltyVersion.findMany({
      where: { tenantId, programId },
      include: includeSites,
      orderBy: { number: 'desc' },
    });
  }

  private async version(
    tx: Prisma.TransactionClient,
    tenantId: string,
    programId: string,
    id: string,
    published = false,
  ) {
    const version = await tx.loyaltyVersion.findFirst({
      where: {
        tenantId,
        programId,
        id,
        ...(published && { publishedAt: { not: null } }),
      },
      include: includeSites,
    });
    if (!version) throw new NotFoundException('Version introuvable.');
    return version;
  }

  private async checkSites(
    tx: Prisma.TransactionClient,
    tenantId: string,
    locations: string[],
    config: ReturnType<typeof configuration>,
  ) {
    const sites = locations.length
      ? await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM locations
      WHERE tenant_id = ${tenantId}::uuid AND id IN (${Prisma.join(locations.map((id) => Prisma.sql`${id}::uuid`))})
        AND status = 'active'
      ORDER BY id
      FOR SHARE
    `
      : [];
    if (sites.length !== locations.length)
      invalid(
        'locationIds',
        'Un établissement est indisponible pour cette entreprise.',
      );
    const selected = new Set(locations);
    config.rewards.forEach((reward, index) => {
      if (reward.locationIds.some((id) => !selected.has(id)))
        invalid(
          `rewards[${index}].locationIds`,
          'Sélectionnez des établissements participants.',
        );
    });
  }

  private async createDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    programId: string,
    number: number,
    config: ReturnType<typeof configuration>,
    locations: string[],
  ) {
    const draft = await tx.loyaltyVersion.create({
      data: { tenantId, programId, number, configuration: config },
    });
    await this.writeSites(tx, tenantId, draft.id, locations);
    return this.version(tx, tenantId, programId, draft.id);
  }

  private async writeSites(
    tx: Prisma.TransactionClient,
    tenantId: string,
    versionId: string,
    locations: string[],
  ) {
    if (locations.length)
      await tx.loyaltyVersionLocation.createMany({
        data: locations.map((locationId) => ({
          tenantId,
          versionId,
          locationId,
        })),
      });
  }

  private audit(
    tx: Prisma.TransactionClient,
    scope: Scope,
    resourceId: string,
    action:
      | 'create_loyalty_program'
      | 'edit_loyalty_draft'
      | 'derive_loyalty_draft'
      | 'publish_loyalty_version',
  ) {
    return recordPlatformEvent(tx, {
      ...scope,
      resourceId,
      action,
      result: 'success',
    });
  }
}
