import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial schema migration — creates all core tables.
 * Idempotent: uses IF NOT EXISTS where possible.
 */
export class InitialSchema1700000000001 implements MigrationInterface {
  name = 'InitialSchema1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum types
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "user_role" AS ENUM ('admin', 'editor', 'viewer');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "run_status" AS ENUM ('pending', 'running', 'completed', 'failed', 'timed_out');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "run_trigger_type" AS ENUM ('manual', 'cron', 'webhook');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "step_run_status" AS ENUM ('pending', 'running', 'success', 'failed', 'skipped', 'retrying');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "log_level" AS ENUM ('debug', 'info', 'warn', 'error');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `);

    // Tenants
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tenants" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "name" varchar(255) NOT NULL UNIQUE,
        "slug" varchar(255) NOT NULL UNIQUE,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      );
    `);

    // Users
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "email" varchar(255) NOT NULL,
        "passwordHash" varchar(255) NOT NULL,
        "name" varchar(255) NOT NULL,
        "role" "user_role" NOT NULL DEFAULT 'viewer',
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        UNIQUE("tenantId", "email")
      );
    `);

    // Workflows
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflows" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "tenantId" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "name" varchar(255) NOT NULL,
        "description" text,
        "currentVersion" integer NOT NULL DEFAULT 1,
        "isActive" boolean NOT NULL DEFAULT true,
        "cronExpression" varchar(100),
        "webhookSecret" varchar(255),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        UNIQUE("tenantId", "name")
      );
    `);

    // Workflow versions
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_versions" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "workflowId" uuid NOT NULL REFERENCES "workflows"("id") ON DELETE CASCADE,
        "version" integer NOT NULL,
        "definition" jsonb NOT NULL,
        "changeNote" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        UNIQUE("workflowId", "version")
      );
    `);

    // Runs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "runs" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "tenantId" uuid NOT NULL,
        "workflowId" uuid NOT NULL REFERENCES "workflows"("id") ON DELETE CASCADE,
        "workflowVersion" integer NOT NULL,
        "status" "run_status" NOT NULL DEFAULT 'pending',
        "triggerType" "run_trigger_type" NOT NULL,
        "triggeredBy" varchar(255),
        "error" text,
        "durationMs" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "startedAt" TIMESTAMP,
        "completedAt" TIMESTAMP
      );
    `);

    // Run steps
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "run_steps" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "runId" uuid NOT NULL REFERENCES "runs"("id") ON DELETE CASCADE,
        "stepId" varchar(255) NOT NULL,
        "stepName" varchar(255) NOT NULL,
        "stepType" varchar(50) NOT NULL,
        "status" "step_run_status" NOT NULL DEFAULT 'pending',
        "output" jsonb,
        "error" text,
        "attempts" integer NOT NULL DEFAULT 0,
        "durationMs" integer,
        "startedAt" TIMESTAMP,
        "completedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        UNIQUE("runId", "stepId")
      );
    `);

    // Run logs (append-only)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "run_logs" (
        "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY,
        "runId" uuid NOT NULL REFERENCES "runs"("id") ON DELETE CASCADE,
        "tenantId" uuid NOT NULL,
        "stepId" varchar(255),
        "level" "log_level" NOT NULL DEFAULT 'info',
        "message" text NOT NULL,
        "metadata" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      );
    `);

    // ─── Indexes ────────────────────────────────────────────────────────

    // Composite index for run history list: tenant + workflow + date (most common query)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_runs_tenant_workflow_created"
      ON "runs" ("tenantId", "workflowId", "createdAt" DESC);
    `);

    // Runs by tenant + status (for dashboard health panel)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_runs_tenant_status"
      ON "runs" ("tenantId", "status");
    `);

    // Run logs by run + time (fetch logs for a specific run)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_run_logs_run_created"
      ON "run_logs" ("runId", "createdAt");
    `);

    // Run logs by tenant + time (for cross-run log search)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_run_logs_tenant_created"
      ON "run_logs" ("tenantId", "createdAt");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "run_logs" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "run_steps" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "runs" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_versions" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "workflows" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "users" CASCADE');
    await queryRunner.query('DROP TABLE IF EXISTS "tenants" CASCADE');
    await queryRunner.query('DROP TYPE IF EXISTS "log_level"');
    await queryRunner.query('DROP TYPE IF EXISTS "step_run_status"');
    await queryRunner.query('DROP TYPE IF EXISTS "run_trigger_type"');
    await queryRunner.query('DROP TYPE IF EXISTS "run_status"');
    await queryRunner.query('DROP TYPE IF EXISTS "user_role"');
  }
}
