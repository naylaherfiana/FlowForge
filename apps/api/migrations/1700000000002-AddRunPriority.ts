import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Safe schema alter: add "priority" column to runs table.
 *
 * This demonstrates a production-safe migration pattern:
 * 1. Add column with a DEFAULT so existing rows get the value without a full table rewrite
 * 2. Backfill in batches to avoid long-running locks on large tables
 * 3. The default ensures no application code changes are required before migration runs
 *
 * In production, you'd also:
 * - Run this outside a transaction for large tables (to avoid long locks)
 * - Use advisory locks if multiple instances might run migrations concurrently
 */
export class AddRunPriority1700000000002 implements MigrationInterface {
  name = 'AddRunPriority1700000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Step 1: Add column with safe default (no full table rewrite in PG 11+)
    await queryRunner.query(`
      ALTER TABLE "runs"
      ADD COLUMN IF NOT EXISTS "priority" integer NOT NULL DEFAULT 0;
    `);

    // Step 2: Add a comment documenting the column
    await queryRunner.query(`
      COMMENT ON COLUMN "runs"."priority" IS
      'Execution priority (0=normal, 1=high, -1=low). Higher priority runs are dequeued first.';
    `);

    // Step 3: Backfill existing rows in batches (safe for large tables)
    // In this case, the DEFAULT already handled it, but this pattern is
    // useful when you need to compute values from other columns.
    const BATCH_SIZE = 1000;
    let affected: number;
    do {
      const result = await queryRunner.query(`
        UPDATE "runs"
        SET "priority" = 0
        WHERE "id" IN (
          SELECT "id" FROM "runs"
          WHERE "priority" IS NULL
          LIMIT ${BATCH_SIZE}
        );
      `);
      affected = result?.[1] ?? 0;
    } while (affected >= BATCH_SIZE);

    // Step 4: Create index for priority-based querying
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_runs_priority"
      ON "runs" ("tenantId", "priority" DESC, "createdAt" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_runs_priority"');
    await queryRunner.query('ALTER TABLE "runs" DROP COLUMN IF EXISTS "priority"');
  }
}
