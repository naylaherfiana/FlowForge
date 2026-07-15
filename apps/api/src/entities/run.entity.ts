import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { Workflow } from './workflow.entity';
import { RunStep } from './run-step.entity';
import { RunLog } from './run-log.entity';

export enum RunStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  TIMED_OUT = 'timed_out',
}

export enum RunTriggerType {
  MANUAL = 'manual',
  CRON = 'cron',
  WEBHOOK = 'webhook',
}

@Entity('runs')
@Index(['tenantId', 'workflowId', 'createdAt'])
@Index(['tenantId', 'status'])
export class Run {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  tenantId!: string;

  @Column('uuid')
  workflowId!: string;

  @Column()
  workflowVersion!: number;

  @Column({ type: 'enum', enum: RunStatus, default: RunStatus.PENDING })
  status!: RunStatus;

  @Column({ type: 'enum', enum: RunTriggerType })
  triggerType!: RunTriggerType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  triggeredBy!: string | null;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @Column({ type: 'integer', nullable: true })
  durationMs!: number | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt!: Date | null;

  @ManyToOne(() => Workflow, (workflow) => workflow.runs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflowId' })
  workflow!: Workflow;

  @OneToMany(() => RunStep, (step) => step.run)
  steps!: RunStep[];

  @OneToMany(() => RunLog, (log) => log.run)
  logs!: RunLog[];
}
