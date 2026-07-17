import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Run, RunStep, RunLog, Workflow } from '../../entities';
import { RunsService } from './runs.service';
import { RunsController } from './runs.controller';
import { WorkflowsModule } from '../workflows/workflows.module';
import { AuthModule } from '../auth/auth.module';
import { CronService } from './cron.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Run, RunStep, RunLog, Workflow]),
    WorkflowsModule,
    AuthModule,
  ],
  controllers: [RunsController],
  providers: [RunsService, CronService],
  exports: [RunsService],
})
export class RunsModule {}
