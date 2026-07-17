import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like } from 'typeorm';
import { randomUUID } from 'crypto';
import { Workflow, WorkflowVersion } from '../../entities';
import { validateWorkflow } from '../../engine/parser';
import type { WorkflowDefinition } from '../../engine/types';
import type { CreateWorkflowDto, UpdateWorkflowDto } from './workflows.dto';

@Injectable()
export class WorkflowsService {
  constructor(
    @InjectRepository(Workflow)
    private readonly workflowRepo: Repository<Workflow>,
    @InjectRepository(WorkflowVersion)
    private readonly versionRepo: Repository<WorkflowVersion>,
  ) {}

  async create(tenantId: string, dto: CreateWorkflowDto): Promise<Workflow> {
    // Validate the DAG definition
    const definition: WorkflowDefinition = {
      name: dto.name,
      description: dto.description,
      steps: dto.steps as any, // Cast DTO steps to any to bypass strict union types during creation
      globalTimeoutMs: dto.globalTimeoutMs,
    };

    try {
      validateWorkflow(definition);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid workflow definition',
      );
    }

    // Check for duplicate name within tenant
    const existing = await this.workflowRepo.findOne({
      where: { tenantId, name: dto.name },
    });
    if (existing) {
      throw new ConflictException(
        `Workflow "${dto.name}" already exists in this tenant`,
      );
    }

    // Create workflow
    const workflow = this.workflowRepo.create({
      tenantId,
      name: dto.name,
      description: dto.description ?? null,
      cronExpression: dto.cronExpression ?? null,
      webhookSecret: randomUUID(), // auto-generate webhook secret
      currentVersion: 1,
    });

    const savedWorkflow = await this.workflowRepo.save(workflow);

    // Create version 1
    const version = this.versionRepo.create({
      workflowId: savedWorkflow.id,
      version: 1,
      definition,
      changeNote: dto.changeNote ?? 'Initial version',
    });
    await this.versionRepo.save(version);

    return savedWorkflow;
  }

  async findAll(
    tenantId: string,
    options: { search?: string; page?: number; limit?: number },
  ): Promise<{ data: Workflow[]; total: number; page: number; limit: number }> {
    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { tenantId };
    if (options.search) {
      where['name'] = Like(`%${options.search}%`);
    }

    const [data, total] = await this.workflowRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOne(tenantId: string, id: string): Promise<Workflow> {
    const workflow = await this.workflowRepo.findOne({
      where: { id, tenantId },
      relations: { versions: true },
    });

    if (!workflow) {
      throw new NotFoundException(`Workflow ${id} not found`);
    }

    return workflow;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateWorkflowDto,
  ): Promise<Workflow> {
    const workflow = await this.workflowRepo.findOne({
      where: { id, tenantId },
    });
    if (!workflow) throw new NotFoundException('Workflow not found');

    // If steps are provided, validate and create new version
    if (dto.steps) {
      const definition: WorkflowDefinition = {
        name: dto.name ?? workflow.name,
        description: dto.description ?? workflow.description ?? undefined,
        steps: dto.steps as any, // Cast DTO steps to any to bypass strict union types during update
        globalTimeoutMs: dto.globalTimeoutMs,
      };

      try {
        validateWorkflow(definition);
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Invalid workflow definition',
        );
      }

      const newVersion = workflow.currentVersion + 1;
      const version = this.versionRepo.create({
        workflowId: workflow.id,
        version: newVersion,
        definition,
        changeNote: dto.changeNote ?? `Updated to version ${newVersion}`,
      });
      await this.versionRepo.save(version);

      workflow.currentVersion = newVersion;
    }

    if (dto.name) workflow.name = dto.name;
    if (dto.description !== undefined) workflow.description = dto.description ?? null;
    if (dto.cronExpression !== undefined) workflow.cronExpression = dto.cronExpression ?? null;

    return this.workflowRepo.save(workflow);
  }

  async rollback(
    tenantId: string,
    id: string,
    targetVersion: number,
  ): Promise<Workflow> {
    const workflow = await this.workflowRepo.findOne({
      where: { id, tenantId },
    });
    if (!workflow) throw new NotFoundException('Workflow not found');

    const version = await this.versionRepo.findOne({
      where: { workflowId: workflow.id, version: targetVersion },
    });

    if (!version) {
      throw new NotFoundException(
        `Version ${targetVersion} not found for workflow ${id}`,
      );
    }

    // Create a new version with the old definition (don't mutate history)
    const newVersion = workflow.currentVersion + 1;
    const rollbackVersion = this.versionRepo.create({
      workflowId: workflow.id,
      version: newVersion,
      definition: version.definition,
      changeNote: `Rolled back to version ${targetVersion}`,
    });
    await this.versionRepo.save(rollbackVersion);

    workflow.currentVersion = newVersion;
    workflow.name = version.definition.name;
    workflow.description = version.definition.description ?? null;
    return this.workflowRepo.save(workflow);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const workflow = await this.findOne(tenantId, id);
    await this.workflowRepo.remove(workflow);
  }

  async getVersion(
    tenantId: string,
    workflowId: string,
    version?: number,
  ): Promise<WorkflowVersion> {
    const workflow = await this.findOne(tenantId, workflowId);
    const targetVersion = version ?? workflow.currentVersion;

    const wfVersion = await this.versionRepo.findOne({
      where: { workflowId: workflow.id, version: targetVersion },
    });

    if (!wfVersion) {
      throw new NotFoundException(`Version ${targetVersion} not found`);
    }

    return wfVersion;
  }
}
