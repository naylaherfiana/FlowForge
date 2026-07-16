import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  Tenant,
  User,
  Workflow,
  WorkflowVersion,
  Run,
  RunStep,
  RunLog,
} from '../entities';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USER', 'flowforge'),
        password: config.get<string>('DB_PASSWORD', 'flowforge'),
        database: config.get<string>('DB_NAME', 'flowforge'),
        entities: [Tenant, User, Workflow, WorkflowVersion, Run, RunStep, RunLog],
        synchronize: false, // always use migrations in production
        logging: config.get<string>('DB_LOGGING', 'false') === 'true',
      }),
    }),
    TypeOrmModule.forFeature([
      Tenant,
      User,
      Workflow,
      WorkflowVersion,
      Run,
      RunStep,
      RunLog,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
