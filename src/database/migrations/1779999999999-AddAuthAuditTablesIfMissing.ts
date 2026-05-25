import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates api_keys and audit_logs tables on PostgreSQL if they are missing.
 *
 * Why this is needed:
 *   In previous versions, api_keys and audit_logs lived in a separate SQLite
 *   database (main.sqlite) while operational data could optionally live in
 *   PostgreSQL. When those auth/audit entities were moved to the unified 'data'
 *   connection, existing PostgreSQL databases already had migration
 *   1770108659848-AddMessageStatus marked as executed, but that migration did
 *   NOT create api_keys/audit_logs for users whose 'main' connection was still
 *   SQLite.
 *
 *   This migration is idempotent: it uses CREATE TABLE IF NOT EXISTS and
 *   CREATE INDEX IF NOT EXISTS, so running it twice is safe.
 *
 *   On SQLite this is a no-op because synchronize:true (or the base migration)
 *   already handles table creation.
 */
export class AddAuthAuditTablesIfMissing1779999999999 implements MigrationInterface {
  name = 'AddAuthAuditTablesIfMissing1779999999999';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (queryRunner.connection.options.type !== 'postgres') return;

    const apiKeysExists = await queryRunner.hasTable('api_keys');
    if (!apiKeysExists) {
      await queryRunner.query(
        `CREATE TABLE "api_keys" (
          "id" varchar PRIMARY KEY NOT NULL DEFAULT gen_random_uuid()::varchar,
          "name" varchar(100) NOT NULL,
          "keyHash" varchar(64) NOT NULL,
          "keyPrefix" varchar(12) NOT NULL,
          "role" varchar(20) NOT NULL DEFAULT 'operator',
          "allowedIps" text,
          "allowedSessions" text,
          "isActive" boolean NOT NULL DEFAULT true,
          "expiresAt" timestamp,
          "lastUsedAt" timestamp,
          "usageCount" integer NOT NULL DEFAULT 0,
          "createdAt" timestamp NOT NULL DEFAULT NOW(),
          "updatedAt" timestamp NOT NULL DEFAULT NOW()
        )`,
      );
      await queryRunner.query(
        `CREATE UNIQUE INDEX "IDX_df3b25181df0b4b59bd93f16e1" ON "api_keys" ("keyHash")`,
      );
    }

    const auditLogsExists = await queryRunner.hasTable('audit_logs');
    if (!auditLogsExists) {
      await queryRunner.query(
        `CREATE TABLE "audit_logs" (
          "id" varchar PRIMARY KEY NOT NULL DEFAULT gen_random_uuid()::varchar,
          "action" varchar(50) NOT NULL,
          "severity" varchar(10) NOT NULL DEFAULT 'info',
          "apiKeyId" varchar(36),
          "apiKeyName" varchar(100),
          "sessionId" varchar(36),
          "sessionName" varchar(100),
          "ipAddress" varchar(45),
          "userAgent" varchar(500),
          "method" varchar(10),
          "path" varchar(500),
          "statusCode" integer,
          "metadata" text,
          "errorMessage" text,
          "createdAt" timestamp NOT NULL DEFAULT NOW()
        )`,
      );
      await queryRunner.query(
        `CREATE INDEX "IDX_cee5459245f652b75eb2759b4c" ON "audit_logs" ("action")`,
      );
      await queryRunner.query(
        `CREATE INDEX "IDX_741fa976d1e04e695f3aa23cb8" ON "audit_logs" ("apiKeyId")`,
      );
      await queryRunner.query(
        `CREATE INDEX "IDX_dd2b6e43c767b6b5b2bb227ace" ON "audit_logs" ("sessionId")`,
      );
      await queryRunner.query(
        `CREATE INDEX "IDX_c69efb19bf127c97e6740ad530" ON "audit_logs" ("createdAt")`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Intentionally left empty — we never want to drop auth/audit tables
    // automatically and risk losing user data.
  }
}
