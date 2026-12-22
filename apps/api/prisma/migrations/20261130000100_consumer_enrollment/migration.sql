BEGIN;

-- CreateTable
CREATE TABLE "consumers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "verified_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consumers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumer_enrollments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "consumer_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "joined_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consumer_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumer_consents" (
    "enrollment_id" UUID NOT NULL,
    "link_id" UUID NOT NULL,
    "notice" TEXT NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consumer_consents_pkey" PRIMARY KEY ("enrollment_id")
);

-- CreateTable
CREATE TABLE "consumer_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "tenant_id" UUID,
    "program_id" UUID,
    "token_hash" CHAR(64) NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "consumer_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumer_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "consumer_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "consumer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "consumers_email_key" ON "consumers"("email");

-- CreateIndex
CREATE INDEX "consumer_enrollments_tenant_id_program_id_version_id_idx" ON "consumer_enrollments"("tenant_id", "program_id", "version_id");

-- CreateIndex
CREATE UNIQUE INDEX "consumer_enrollments_consumer_id_program_id_key" ON "consumer_enrollments"("consumer_id", "program_id");

-- CreateIndex
CREATE UNIQUE INDEX "consumer_consents_link_id_key" ON "consumer_consents"("link_id");

-- CreateIndex
CREATE UNIQUE INDEX "consumer_links_token_hash_key" ON "consumer_links"("token_hash");

-- CreateIndex
CREATE INDEX "consumer_links_email_purpose_program_id_idx" ON "consumer_links"("email", "purpose", "program_id");

-- CreateIndex
CREATE UNIQUE INDEX "consumer_sessions_token_hash_key" ON "consumer_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "consumer_sessions_consumer_id_idx" ON "consumer_sessions"("consumer_id");

-- AddForeignKey
ALTER TABLE "consumer_enrollments" ADD CONSTRAINT "consumer_enrollments_consumer_id_fkey" FOREIGN KEY ("consumer_id") REFERENCES "consumers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consumer_enrollments" ADD CONSTRAINT "consumer_enrollments_tenant_id_program_id_version_id_fkey" FOREIGN KEY ("tenant_id", "program_id", "version_id") REFERENCES "loyalty_versions"("tenant_id", "program_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consumer_consents" ADD CONSTRAINT "consumer_consents_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "consumer_enrollments"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consumer_consents" ADD CONSTRAINT "consumer_consents_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "consumer_links"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consumer_links" ADD CONSTRAINT "consumer_links_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "loyalty_programs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consumer_sessions" ADD CONSTRAINT "consumer_sessions_consumer_id_fkey" FOREIGN KEY ("consumer_id") REFERENCES "consumers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "consumers" ADD CHECK ("email" <> '' AND "email" = lower(btrim("email")));
ALTER TABLE "consumer_links"
    ADD CHECK ("email" <> '' AND "email" = lower(btrim("email"))),
    ADD CHECK (
        ("purpose" = 'enroll' AND "tenant_id" IS NOT NULL AND "program_id" IS NOT NULL)
        OR ("purpose" = 'recover' AND "tenant_id" IS NULL AND "program_id" IS NULL AND NOT "marketing")
    ),
    ADD CHECK ("expires_at" = "requested_at" + interval '15 minutes'),
    ADD CHECK ("consumed_at" IS NULL OR "revoked_at" IS NULL);
ALTER TABLE "consumer_sessions" ADD CHECK ("expires_at" > "created_at");
ALTER TABLE "consumer_enrollments" ADD CHECK ("status" = 'active');

CREATE FUNCTION protect_consumer_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF (NEW.id, NEW.consumer_id, NEW.tenant_id, NEW.program_id, NEW.version_id, NEW.joined_at)
            IS DISTINCT FROM (OLD.id, OLD.consumer_id, OLD.tenant_id, OLD.program_id, OLD.version_id, OLD.joined_at) THEN
            RAISE EXCEPTION 'consumer enrollment identity is immutable';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM loyalty_versions
        WHERE tenant_id = NEW.tenant_id AND program_id = NEW.program_id
          AND id = NEW.version_id AND published_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'consumer enrollment requires a published version of its program';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_consumer_enrollment BEFORE INSERT OR UPDATE ON "consumer_enrollments"
FOR EACH ROW EXECUTE FUNCTION protect_consumer_enrollment();

COMMIT;
