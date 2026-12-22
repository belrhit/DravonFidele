BEGIN;

-- CreateEnum
CREATE TYPE "manual_payment_method" AS ENUM ('bank_transfer', 'cash', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "platform_action" ADD VALUE 'read_tenant';
ALTER TYPE "platform_action" ADD VALUE 'list_tenant_status';
ALTER TYPE "platform_action" ADD VALUE 'change_tenant_status';
ALTER TYPE "platform_action" ADD VALUE 'list_plans';
ALTER TYPE "platform_action" ADD VALUE 'create_plan';
ALTER TYPE "platform_action" ADD VALUE 'change_plan';
ALTER TYPE "platform_action" ADD VALUE 'archive_plan';
ALTER TYPE "platform_action" ADD VALUE 'list_subscriptions';
ALTER TYPE "platform_action" ADD VALUE 'read_subscription';
ALTER TYPE "platform_action" ADD VALUE 'create_subscription';
ALTER TYPE "platform_action" ADD VALUE 'renew_subscription';
ALTER TYPE "platform_action" ADD VALUE 'cancel_subscription';
ALTER TYPE "platform_action" ADD VALUE 'list_payments';
ALTER TYPE "platform_action" ADD VALUE 'record_payment';
ALTER TYPE "platform_action" ADD VALUE 'void_payment';
ALTER TYPE "platform_action" ADD VALUE 'list_tenant_audit';

-- AlterTable
ALTER TABLE "platform_audit_events" ADD COLUMN     "resource_id" UUID,
ADD COLUMN     "tenant_id" UUID;

-- CreateTable
CREATE TABLE "tenant_status_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "previous_status" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_status_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "annual_price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "previous_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" UUID NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancellation_reason" TEXT,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "manual_payment_method" NOT NULL,
    "method_detail" TEXT,
    "external_reference" TEXT,
    "paid_on" DATE NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "void_reason" TEXT,

    CONSTRAINT "manual_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commercial_operations" (
    "tenant_id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "resource_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commercial_operations_pkey" PRIMARY KEY ("tenant_id","key")
);

-- CreateIndex
CREATE INDEX "tenant_status_events_tenant_id_created_at_id_idx" ON "tenant_status_events"("tenant_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE INDEX "subscription_plans_created_at_id_idx" ON "subscription_plans"("created_at", "id");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_starts_on_ends_on_idx" ON "subscriptions"("tenant_id", "starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_previous_id_idx" ON "subscriptions"("tenant_id", "previous_id");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_created_at_id_idx" ON "subscriptions"("tenant_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_tenant_id_id_key" ON "subscriptions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_tenant_id_id_currency_key" ON "subscriptions"("tenant_id", "id", "currency");

-- CreateIndex
CREATE INDEX "manual_payments_tenant_id_subscription_id_created_at_id_idx" ON "manual_payments"("tenant_id", "subscription_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "platform_audit_events_tenant_id_created_at_id_idx" ON "platform_audit_events"("tenant_id", "created_at", "id");

-- AddForeignKey
ALTER TABLE "tenant_status_events" ADD CONSTRAINT "tenant_status_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "tenant_status_events" ADD CONSTRAINT "tenant_status_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_previous_id_fkey" FOREIGN KEY ("tenant_id", "previous_id") REFERENCES "subscriptions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manual_payments" ADD CONSTRAINT "manual_payments_tenant_id_subscription_id_currency_fkey" FOREIGN KEY ("tenant_id", "subscription_id", "currency") REFERENCES "subscriptions"("tenant_id", "id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manual_payments" ADD CONSTRAINT "manual_payments_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manual_payments" ADD CONSTRAINT "manual_payments_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "commercial_operations" ADD CONSTRAINT "commercial_operations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Cast actions to text so new enum values are usable in the migration transaction.
ALTER TABLE "platform_audit_events" DROP CONSTRAINT "platform_audit_actor_check";
ALTER TABLE "platform_audit_events" ADD CONSTRAINT "platform_audit_actor_check" CHECK (
    ("action"::text IN ('provision', 'recover') AND "operator_uid" IS NOT NULL AND "actor_id" IS NULL
        AND "tenant_id" IS NULL AND "resource_id" IS NULL)
    OR
    ("action"::text NOT IN ('provision', 'recover') AND "operator_uid" IS NULL AND "target_id" IS NULL
        AND ("result" NOT IN ('success', 'unchanged') OR "actor_id" IS NOT NULL))
);

ALTER TABLE "tenant_status_events" ADD CHECK (
    ("previous_status" = 'active' AND "status" = 'suspended' AND length(btrim(coalesce("reason", ''))) > 0)
    OR ("previous_status" IN ('inactive', 'suspended') AND "status" = 'active')
);
ALTER TABLE "subscription_plans" ADD CHECK ("annual_price_minor" > 0 AND "currency" ~ '^[A-Z]{3}$');
ALTER TABLE "subscriptions"
    ADD CHECK ("amount_minor" > 0 AND "starts_on" < "ends_on" AND "currency" ~ '^[A-Z]{3}$'),
    ADD CHECK (("cancelled_at" IS NULL AND "cancelled_by_id" IS NULL AND "cancellation_reason" IS NULL)
        OR ("cancelled_at" IS NOT NULL AND "cancelled_by_id" IS NOT NULL AND length(btrim(coalesce("cancellation_reason", ''))) > 0));
ALTER TABLE "manual_payments"
    ADD CHECK ("amount_minor" > 0),
    ADD CHECK (("method" = 'other' AND length(btrim(coalesce("method_detail", ''))) > 0)
        OR ("method" <> 'other' AND "method_detail" IS NULL)),
    ADD CHECK (("voided_at" IS NULL AND "voided_by_id" IS NULL AND "void_reason" IS NULL)
        OR ("voided_at" IS NOT NULL AND "voided_by_id" IS NOT NULL AND length(btrim(coalesce("void_reason", ''))) > 0));

-- Single-point UUID ranges let native GiST compare tenant identities without an extension.
CREATE TYPE "commercial_tenant_range" AS RANGE (subtype = uuid);
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_no_overlap"
    EXCLUDE USING gist (
        "commercial_tenant_range"("tenant_id", "tenant_id", '[]') WITH &&,
        daterange("starts_on", "ends_on", '[)') WITH &&
    ) WHERE ("cancelled_at" IS NULL);

CREATE UNIQUE INDEX "subscriptions_one_current_successor"
    ON "subscriptions" ("tenant_id", "previous_id")
    WHERE "previous_id" IS NOT NULL AND "cancelled_at" IS NULL;
CREATE UNIQUE INDEX "manual_payments_valid_reference"
    ON "manual_payments" ("tenant_id", "method", "external_reference")
    WHERE "external_reference" IS NOT NULL AND "voided_at" IS NULL;

COMMIT;
