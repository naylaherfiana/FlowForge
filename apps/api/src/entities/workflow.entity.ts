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
import { Tenant } from './tenant.entity';
import { WorkflowVersion } from './workflow-version.entity';
import { Run } from './run.entity';

@Entity('workflows')
@Index(['tenantId', 'name'], { unique: true })
export class Workflow {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  tenantId!: string;

  @Column({ length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ default: 1 })
  currentVersion!: number;

  @Column({ default: true })
  isActive!: boolean;

  /** Cron expression for scheduled triggering (null = manual/webhook only) */
  @Column({ type: 'varchar', length: 100, nullable: true })
  cronExpression!: string | null;

  /** Webhook secret for webhook-triggered workflows */
  @Column({ type: 'varchar', length: 255, nullable: true })
  webhookSecret!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @ManyToOne(() => Tenant, (tenant) => tenant.workflows, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenantId' })
  tenant!: Tenant;

  @OneToMany(() => WorkflowVersion, (version) => version.workflow)
  versions!: WorkflowVersion[];

  @OneToMany(() => Run, (run) => run.workflow)
  runs!: Run[];
}
