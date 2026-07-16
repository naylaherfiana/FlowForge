import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import {
  Run,
  RunStatus,
  RunTriggerType,
  RunStep,
  StepRunStatus,
  RunLog,
  LogLevel,
} from '../../entities';
import { WorkflowsService } from '../workflows/workflows.service';
import { EventsGateway } from '../events/events.gateway';
import { executeWorkflow } from '../../engine/executor';
import type { StepHandler, StepDefinition, ExecutionContext } from '../../engine/types';

@Injectable()
export class RunsService {
  constructor(
    @InjectRepository(Run)
    private readonly runRepo: Repository<Run>,
    @InjectRepository(RunStep)
    private readonly runStepRepo: Repository<RunStep>,
    @InjectRepository(RunLog)
    private readonly runLogRepo: Repository<RunLog>,
    private readonly workflowsService: WorkflowsService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  async triggerRun(
    tenantId: string,
    workflowId: string,
    triggerType: RunTriggerType,
    options?: { version?: number; triggeredBy?: string },
  ): Promise<Run> {
    // Get workflow version
    const wfVersion = await this.workflowsService.getVersion(
      tenantId,
      workflowId,
      options?.version,
    );

    // Create run record
    const run = this.runRepo.create({
      tenantId,
      workflowId,
      workflowVersion: wfVersion.version,
      status: RunStatus.PENDING,
      triggerType,
      triggeredBy: options?.triggeredBy ?? null,
    });
    const savedRun = await this.runRepo.save(run);

    // Create run step records for each step in the definition
    const stepRecords = wfVersion.definition.steps.map((step) =>
      this.runStepRepo.create({
        runId: savedRun.id,
        stepId: step.id,
        stepName: step.name,
        stepType: step.type,
        status: StepRunStatus.PENDING,
        attempts: 0,
      }),
    );
    await this.runStepRepo.save(stepRecords);

    // Execute asynchronously (don't await — fire and forget)
    this.executeRunAsync(savedRun.id, tenantId, wfVersion.definition).catch(
      (error) => {
        console.error(`Run ${savedRun.id} execution error:`, error);
      },
    );

    return savedRun;
  }

  private async executeRunAsync(
    runId: string,
    tenantId: string,
    definition: { name: string; description?: string; steps: StepDefinition[]; globalTimeoutMs?: number },
  ): Promise<void> {
    // Update status to running
    await this.runRepo.update(runId, {
      status: RunStatus.RUNNING,
      startedAt: new Date(),
    });
    this.eventsGateway.emitRunUpdate(tenantId, runId, { status: RunStatus.RUNNING });

    await this.addLog(runId, tenantId, null, LogLevel.INFO, 'Workflow execution started');

    // Build step handlers
    const handlers = new Map<string, StepHandler>();
    const self = this;

    const makeHandler = (type: string): StepHandler => {
      return async (step: StepDefinition, ctx: ExecutionContext) => {
        // Update step status
        await self.runStepRepo.update(
          { runId, stepId: step.id },
          { status: StepRunStatus.RUNNING, startedAt: new Date() },
        );
        self.eventsGateway.emitStepUpdate(tenantId, runId, step.id, { status: StepRunStatus.RUNNING });

        await self.addLog(runId, tenantId, step.id, LogLevel.INFO, `Step "${step.name}" started`);

        // Simulate step execution based on type
        let output: unknown;
        switch (type) {
          case 'http': {
            const config = step.config as { url: string; method: string };
            await self.addLog(runId, tenantId, step.id, LogLevel.DEBUG, `HTTP ${config.method} ${config.url}`);
            // Simulate HTTP call
            output = { status: 200, body: { success: true } };
            break;
          }
          case 'script': {
            const config = step.config as { script: string };
            await self.addLog(runId, tenantId, step.id, LogLevel.DEBUG, `Executing script: ${config.script.substring(0, 100)}`);
            output = { exitCode: 0, stdout: 'executed' };
            break;
          }
          case 'delay': {
            const config = step.config as { durationMs: number };
            const delay = Math.min(config.durationMs, 5000); // Cap at 5s for safety
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(resolve, delay);
              ctx.signal.addEventListener('abort', () => {
                clearTimeout(timer);
                reject(new DOMException('Aborted', 'AbortError'));
              }, { once: true });
            });
            output = { waited: delay };
            break;
          }
          case 'conditional': {
            const config = step.config as { expression: string; onTrue: string; onFalse?: string };
            // Simple expression evaluation: always true for MVP
            output = { conditionResult: true, nextStep: config.onTrue };
            break;
          }
          default:
            output = {};
        }

        // Update step as completed
        const completedAt = new Date();
        await self.runStepRepo.update(
          { runId, stepId: step.id },
          {
            status: StepRunStatus.SUCCESS,
            output: output as Record<string, unknown>,
            completedAt,
            attempts: 1,
          },
        );
        self.eventsGateway.emitStepUpdate(tenantId, runId, step.id, { status: StepRunStatus.SUCCESS });

        await self.addLog(runId, tenantId, step.id, LogLevel.INFO, `Step "${step.name}" completed`);

        return output;
      };
    };

    for (const type of ['http', 'script', 'delay', 'conditional']) {
      handlers.set(type, makeHandler(type));
    }

    try {
      const result = await executeWorkflow(definition, {
        handlers,
        onEvent: async (event) => {
          if (event.stepId) {
            const level = event.type.includes('failed') ? LogLevel.ERROR : LogLevel.INFO;
            await self.addLog(runId, tenantId, event.stepId, level, `Event: ${event.type}`);

            if (event.type === 'step:failed') {
              self.eventsGateway.emitStepUpdate(tenantId, runId, event.stepId, { status: StepRunStatus.FAILED });
            } else if (event.type === 'step:retrying') {
              self.eventsGateway.emitStepUpdate(tenantId, runId, event.stepId, { status: StepRunStatus.RETRYING });
            }
          }
        },
      });

      const completedAt = new Date();
      const startedAt = (await this.runRepo.findOne({ where: { id: runId } }))?.startedAt;
      const durationMs = startedAt ? completedAt.getTime() - startedAt.getTime() : null;

      const runStatus = result.status === 'completed' ? RunStatus.COMPLETED :
                        result.status === 'timed_out' ? RunStatus.TIMED_OUT :
                        RunStatus.FAILED;

      await this.runRepo.update(runId, {
        status: runStatus,
        completedAt,
        durationMs,
        error: result.error ?? null,
      });
      this.eventsGateway.emitRunUpdate(tenantId, runId, { status: runStatus });

      // Update any remaining pending steps to skipped
      await this.runStepRepo.update(
        { runId, status: StepRunStatus.PENDING },
        { status: StepRunStatus.SKIPPED },
      );

      await this.addLog(runId, tenantId, null, LogLevel.INFO,
        `Workflow execution ${result.status}${durationMs ? ` in ${durationMs}ms` : ''}`);
    } catch (error) {
      await this.runRepo.update(runId, {
        status: RunStatus.FAILED,
        completedAt: new Date(),
        error: error instanceof Error ? error.message : String(error),
      });
      this.eventsGateway.emitRunUpdate(tenantId, runId, { status: RunStatus.FAILED });

      await this.addLog(runId, tenantId, null, LogLevel.ERROR,
        `Workflow execution failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async findAll(
    tenantId: string,
    workflowId?: string,
    options?: { status?: RunStatus; triggerType?: RunTriggerType; page?: number; limit?: number },
  ) {
    const page = options?.page ?? 1;
    const limit = Math.min(options?.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<Run> = { tenantId };
    if (workflowId) where.workflowId = workflowId;
    if (options?.status) where.status = options.status;
    if (options?.triggerType) where.triggerType = options.triggerType;

    const [data, total] = await this.runRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOne(tenantId: string, id: string): Promise<Run> {
    const run = await this.runRepo.findOne({
      where: { id, tenantId },
      relations: { steps: true },
    });

    if (!run) {
      throw new NotFoundException(`Run ${id} not found`);
    }

    return run;
  }

  async getLogs(tenantId: string, runId: string) {
    // Verify run belongs to tenant
    await this.findOne(tenantId, runId);

    return this.runLogRepo.find({
      where: { runId },
      order: { createdAt: 'ASC' },
    });
  }

  async getHealthStats(tenantId: string) {
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [activeRuns, totalRuns, successRuns, failedRuns, avgDuration] =
      await Promise.all([
        this.runRepo.count({
          where: { tenantId, status: RunStatus.RUNNING },
        }),
        this.runRepo
          .createQueryBuilder('run')
          .where('run.tenantId = :tenantId', { tenantId })
          .andWhere('run.createdAt >= :since', { since: twentyFourHoursAgo })
          .getCount(),
        this.runRepo
          .createQueryBuilder('run')
          .where('run.tenantId = :tenantId', { tenantId })
          .andWhere('run.status = :status', { status: RunStatus.COMPLETED })
          .andWhere('run.createdAt >= :since', { since: twentyFourHoursAgo })
          .getCount(),
        this.runRepo
          .createQueryBuilder('run')
          .where('run.tenantId = :tenantId', { tenantId })
          .andWhere('run.status = :status', { status: RunStatus.FAILED })
          .andWhere('run.createdAt >= :since', { since: twentyFourHoursAgo })
          .getCount(),
        this.runRepo
          .createQueryBuilder('run')
          .select('AVG(run.durationMs)', 'avg')
          .where('run.tenantId = :tenantId', { tenantId })
          .andWhere('run.durationMs IS NOT NULL')
          .andWhere('run.createdAt >= :since', { since: twentyFourHoursAgo })
          .getRawOne<{ avg: string | null }>(),
      ]);

    return {
      activeRuns,
      totalRuns24h: totalRuns,
      successRuns24h: successRuns,
      failedRuns24h: failedRuns,
      successRate24h: totalRuns > 0 ? (successRuns / totalRuns) * 100 : 0,
      avgExecutionTimeMs24h: avgDuration?.avg ? parseFloat(avgDuration.avg) : 0,
    };
  }

  private async addLog(
    runId: string,
    tenantId: string,
    stepId: string | null,
    level: LogLevel,
    message: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const log = this.runLogRepo.create({
      runId,
      tenantId,
      stepId,
      level,
      message,
      metadata: metadata ?? null,
    });
    await this.runLogRepo.save(log);
  }
}
