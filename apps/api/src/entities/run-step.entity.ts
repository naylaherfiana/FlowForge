import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Run } from './run.entity';

export enum StepRunStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
  SKIPPED = 'skipped',
  RETRYING = 'retrying',
}

@Entity('run_steps')
@Index(['runId', 'stepId'], { unique: true })
export class RunStep {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  runId!: string;

  @Column({ length: 255 })
  stepId!: string;

  @Column({ length: 255 })
  stepName!: string;

  @Column({ length: 50 })
  stepType!: string;

  @Column({ type: 'enum', enum: StepRunStatus, default: StepRunStatus.PENDING })
  status!: StepRunStatus;

  @Column({ type: 'jsonb', nullable: true })
  output!: unknown;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @Column({ default: 0 })
  attempts!: number;

  @Column({ type: 'integer', nullable: true })
  durationMs!: number | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @ManyToOne(() => Run, (run) => run.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'runId' })
  run!: Run;
}
