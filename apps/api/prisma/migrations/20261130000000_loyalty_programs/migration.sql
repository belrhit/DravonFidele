BEGIN;

ALTER TYPE "platform_action" ADD VALUE 'create_loyalty_program';
ALTER TYPE "platform_action" ADD VALUE 'edit_loyalty_draft';
ALTER TYPE "platform_action" ADD VALUE 'derive_loyalty_draft';
ALTER TYPE "platform_action" ADD VALUE 'publish_loyalty_version';

CREATE TYPE "loyalty_engine" AS ENUM ('STAMPS', 'POINTS');

CREATE TABLE "loyalty_programs" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL CONSTRAINT "loyalty_programs_tenant_id_fkey" REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    "engine" "loyalty_engine" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loyalty_programs_tenant_id_id_key" UNIQUE ("tenant_id", "id")
);

CREATE TABLE "loyalty_versions" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "number" INTEGER NOT NULL CHECK ("number" > 0),
    "revision" UUID NOT NULL DEFAULT gen_random_uuid(),
    "configuration" JSONB NOT NULL CHECK (jsonb_typeof("configuration") = 'object'),
    "published_at" TIMESTAMPTZ(3),
    "publisher_id" UUID,
    CHECK (("published_at" IS NULL) = ("publisher_id" IS NULL)),
    CONSTRAINT "loyalty_versions_tenant_id_id_key" UNIQUE ("tenant_id", "id"),
    CONSTRAINT "loyalty_versions_tenant_id_program_id_id_key" UNIQUE ("tenant_id", "program_id", "id"),
    CONSTRAINT "loyalty_versions_tenant_id_program_id_number_key" UNIQUE ("tenant_id", "program_id", "number"),
    CONSTRAINT "loyalty_versions_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "loyalty_programs" ("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "loyalty_versions_tenant_id_publisher_id_fkey" FOREIGN KEY ("tenant_id", "publisher_id") REFERENCES "tenant_memberships" ("tenant_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "loyalty_versions_one_draft" ON "loyalty_versions" ("tenant_id", "program_id") WHERE "published_at" IS NULL;

CREATE TABLE "loyalty_version_locations" (
    "tenant_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    PRIMARY KEY ("tenant_id", "version_id", "location_id"),
    CONSTRAINT "loyalty_version_locations_tenant_id_version_id_fkey" FOREIGN KEY ("tenant_id", "version_id") REFERENCES "loyalty_versions" ("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "loyalty_version_locations_tenant_id_location_id_fkey" FOREIGN KEY ("tenant_id", "location_id") REFERENCES "locations" ("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "loyalty_version_locations_tenant_id_location_id_idx" ON "loyalty_version_locations" ("tenant_id", "location_id");

CREATE FUNCTION protect_loyalty_program() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.engine IS DISTINCT FROM OLD.engine THEN
        RAISE EXCEPTION 'loyalty engine is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_loyalty_program BEFORE UPDATE ON "loyalty_programs"
FOR EACH ROW EXECUTE FUNCTION protect_loyalty_program();

CREATE FUNCTION protect_loyalty_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.published_at IS NOT NULL THEN
            RAISE EXCEPTION 'a loyalty version must start as a draft';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.published_at IS NOT NULL THEN
        RAISE EXCEPTION 'published loyalty version is immutable';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF (NEW.id, NEW.tenant_id, NEW.program_id, NEW.number)
        IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.program_id, OLD.number) THEN
        RAISE EXCEPTION 'loyalty version identity is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_loyalty_version BEFORE INSERT OR UPDATE OR DELETE ON "loyalty_versions"
FOR EACH ROW EXECUTE FUNCTION protect_loyalty_version();

CREATE FUNCTION protect_loyalty_version_location() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    published TIMESTAMPTZ(3);
    site "loyalty_version_locations"%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'replace draft locations using insert/delete';
    END IF;
    IF TG_OP = 'INSERT' THEN site := NEW; ELSE site := OLD; END IF;
    SELECT published_at INTO published
    FROM "loyalty_versions"
    WHERE tenant_id = site.tenant_id AND id = site.version_id
    FOR UPDATE;
    IF published IS NOT NULL THEN
        RAISE EXCEPTION 'published loyalty locations are immutable';
    END IF;
    RETURN site;
END;
$$;

CREATE TRIGGER protect_loyalty_version_location BEFORE INSERT OR UPDATE OR DELETE ON "loyalty_version_locations"
FOR EACH ROW EXECUTE FUNCTION protect_loyalty_version_location();

COMMIT;
