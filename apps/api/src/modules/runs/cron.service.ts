import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Not, IsNull } from 'typeorm';
import * as cronParser from 'cron-parser';
import { Workflow, RunTriggerType } from '../../entities';
import { RunsService } from './runs.service';

@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(
    @InjectRepository(Workflow)
    private readonly workflowRepo: Repository<Workflow>,
    private readonly runsService: RunsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleCron() {
    this.logger.debug('Checking workflows for scheduled cron executions...');
    const now = new Date();
    
    // Find all workflows that have a cron expression
    const workflows = await this.workflowRepo.find({
      where: { cronExpression: Not(IsNull()) },
    });

    for (const workflow of workflows) {
      if (!workflow.cronExpression) continue;
      
      try {
        const interval = cronParser.parseExpression(workflow.cronExpression, { currentDate: now });
        // The prev() method gives the last execution time matching the cron.
        // For a cron that should run exactly at this minute, prev() will be very close to `now`.
        const prev = interval.prev().toDate();
        const diffMs = now.getTime() - prev.getTime();
        
        // If the cron's last execution time is within the last 60 seconds, run it!
        // We use 60000ms (1 minute) as the threshold because this cron runs every minute.
        if (diffMs >= 0 && diffMs < 60000) {
          this.logger.log(`Triggering scheduled run for workflow: ${workflow.id}`);
          await this.runsService.triggerRun(
            workflow.tenantId,
            workflow.id,
            RunTriggerType.CRON,
            { triggeredBy: 'cron_scheduler' },
          );
        }
      } catch (e) {
        this.logger.error(`Invalid cron expression for workflow ${workflow.id}: ${workflow.cronExpression}`, e);
      }
    }
  }
}
