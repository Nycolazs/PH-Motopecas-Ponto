-- Identity provider: systems that sign people in through this API, and a credential version they
-- can watch to end their own sessions. Additive only, so the previous API version keeps working.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'IDENTITY_CLIENT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'IDENTITY_CLIENT_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'IDENTITY_VERIFY_SUCCEEDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'IDENTITY_VERIFY_FAILED';
ALTER TYPE "AuditTargetType" ADD VALUE IF NOT EXISTS 'IDENTITY_CLIENT';

ALTER TABLE "users" ADD COLUMN "credential_version" INTEGER NOT NULL DEFAULT 1;

-- A trigger covers every writer of password_hash: API, bootstrap, seeds, scripts and manual SQL.
-- The automatic rehash at sign-in (Argon2 policy change) also counts; that is accepted, since it
-- is rare and only makes the connected systems ask for the password once more.
CREATE FUNCTION bump_user_credential_version() RETURNS trigger AS $$
BEGIN
    NEW."credential_version" := OLD."credential_version" + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_bump_credential_version
    BEFORE UPDATE ON "users"
    FOR EACH ROW
    WHEN (NEW."password_hash" IS DISTINCT FROM OLD."password_hash")
    EXECUTE FUNCTION bump_user_credential_version();

CREATE TABLE "identity_clients" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "key_prefix" VARCHAR(16) NOT NULL,
    "key_hash" CHAR(64) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_id" UUID,
    "last_used_at" TIMESTAMPTZ(6),

    CONSTRAINT "identity_clients_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "identity_clients_name_not_blank" CHECK (length(btrim("name")) >= 2),
    CONSTRAINT "identity_clients_key_hash_sha256" CHECK ("key_hash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "identity_clients_revocation_complete" CHECK (("revoked_at" IS NULL) = ("revoked_by_id" IS NULL))
);

CREATE UNIQUE INDEX "identity_clients_key_hash_key" ON "identity_clients"("key_hash");
-- One connected system per name (ignoring case); the name is free again after a revocation.
CREATE UNIQUE INDEX "identity_clients_one_active_per_name"
    ON "identity_clients"(lower("name")) WHERE "revoked_at" IS NULL;

ALTER TABLE "identity_clients"
    ADD CONSTRAINT "identity_clients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "identity_clients_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
