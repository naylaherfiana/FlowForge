import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Workflow } from './workflow.entity';
import type { WorkflowDefinition } from '../engine/types';

@Entity('workflow_versions')
@Index(['workflowId', 'version'], { unique: true })
export class WorkflowVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  workflowId!: string;

  @Column()
  version!: number;

  /** The full DAG definition stored as JSON */
  @Column({ type: 'jsonb' })
  definition!: WorkflowDefinition;

  @Column({ type: 'text', nullable: true })
  changeNote!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @ManyToOne(() => Workflow, (workflow) => workflow.versions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workflowId' })
  workflow!: Workflow;
}
