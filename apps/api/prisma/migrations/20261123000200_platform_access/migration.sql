BEGIN;

-- CreateEnum
CREATE TYPE "platform_action" AS ENUM ('read_identity', 'list_tenants', 'provision', 'recover');

-- CreateEnum
CREATE TYPE "platform_result" AS ENUM ('success', 'unchanged', 'denied', 'error');

-- CreateTable
CREATE TABLE "platform_admins" (
    "user_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "platform_admins_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "platform_audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID,
    "target_id" UUID,
    "operator_uid" INTEGER,
    "action" "platform_action" NOT NULL,
    "result" "platform_result" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_audit_events_actor_id_created_at_idx" ON "platform_audit_events"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_events_target_id_idx" ON "platform_audit_events"("target_id");

-- CreateIndex
CREATE INDEX "tenants_created_at_id_idx" ON "tenants"("created_at" DESC, "id");

-- CreateIndex
CREATE INDEX "tenants_status_created_at_id_idx" ON "tenants"("status", "created_at" DESC, "id");

-- AddForeignKey
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "platform_audit_events" ADD CONSTRAINT "platform_audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "platform_audit_events" ADD CONSTRAINT "platform_audit_events_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "platform_audit_events" ADD CONSTRAINT "platform_audit_actor_check"
    CHECK (
        ("action" IN ('provision', 'recover') AND "operator_uid" IS NOT NULL AND "actor_id" IS NULL)
        OR
        ("action" IN ('read_identity', 'list_tenants') AND "operator_uid" IS NULL AND "target_id" IS NULL
            AND ("result" <> 'success' OR "actor_id" IS NOT NULL))
    );

COMMIT;
