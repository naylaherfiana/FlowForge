import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Run, RunStep, RunLog } from '../../entities';
import { RunsService } from './runs.service';
import { RunsController } from './runs.controller';
import { WorkflowsModule } from '../workflows/workflows.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Run, RunStep, RunLog]),
    WorkflowsModule,
    AuthModule,
  ],
  controllers: [RunsController],
  providers: [RunsService],
  exports: [RunsService],
})
export class RunsModule {}
