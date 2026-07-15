import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Run } from './run.entity';

export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error',
}

/**
 * Append-only execution log table.
 *
 * Design decision: Using a PostgreSQL append-only table rather than a separate
 * document store (e.g., MongoDB, Elasticsearch). Rationale:
 * - Query patterns are simple: fetch by run_id, filter by level
 * - Avoids adding a second storage technology for an MVP
 * - Can be partitioned by created_at month for write performance at scale
 * - For production, would add time-based partitioning and consider archival to S3
 */
@Entity('run_logs')
@Index(['runId', 'createdAt'])
@Index(['tenantId', 'createdAt'])
export class RunLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  runId!: string;

  @Column('uuid')
  tenantId!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  stepId!: string | null;

  @Column({ type: 'enum', enum: LogLevel, default: LogLevel.INFO })
  level!: LogLevel;

  @Column({ type: 'text' })
  message!: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt!: Date;

  @ManyToOne(() => Run, (run) => run.logs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'runId' })
  run!: Run;
}
