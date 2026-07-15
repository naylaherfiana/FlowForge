import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RunsService } from './runs.service';
import { TriggerRunDto, ListRunsQueryDto } from './runs.dto';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole, RunTriggerType } from '../../entities';
import { WorkflowsService } from '../workflows/workflows.service';
import type { AuthenticatedUser } from '../auth/auth.dto';

@Controller()
export class RunsController {
  constructor(
    private readonly runsService: RunsService,
    private readonly workflowsService: WorkflowsService,
  ) {}

  // ─── Authenticated endpoints ──────────────────────────────────────────

  @Post('workflows/:workflowId/runs')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.EDITOR)
  async triggerManualRun(
    @Request() req: { user: AuthenticatedUser },
    @Param('workflowId') workflowId: string,
    @Body() dto: TriggerRunDto,
  ) {
    return this.runsService.triggerRun(
      req.user.tenantId,
      workflowId,
      RunTriggerType.MANUAL,
      { version: dto.version, triggeredBy: req.user.email },
    );
  }

  @Get('workflows/:workflowId/runs')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.VIEWER)
  async listRunsForWorkflow(
    @Request() req: { user: AuthenticatedUser },
    @Param('workflowId') workflowId: string,
    @Query() query: ListRunsQueryDto,
  ) {
    return this.runsService.findAll(req.user.tenantId, workflowId, query);
  }

  @Get('runs')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.VIEWER)
  async listAllRuns(
    @Request() req: { user: AuthenticatedUser },
    @Query() query: ListRunsQueryDto,
  ) {
    return this.runsService.findAll(req.user.tenantId, undefined, query);
  }

  @Get('runs/:id')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.VIEWER)
  async getRunDetail(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.runsService.findOne(req.user.tenantId, id);
  }

  @Get('runs/:id/logs')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.VIEWER)
  async getRunLogs(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.runsService.getLogs(req.user.tenantId, id);
  }

  @Get('health/stats')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(UserRole.VIEWER)
  async getHealthStats(@Request() req: { user: AuthenticatedUser }) {
    return this.runsService.getHealthStats(req.user.tenantId);
  }

  // ─── Webhook endpoint (no JWT — uses webhook secret) ──────────────────

  @Post('webhooks/:workflowId/trigger')
  async webhookTrigger(
    @Param('workflowId') workflowId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-webhook-secret') webhookSecret: string,
  ) {
    if (!tenantId || !webhookSecret) {
      throw new UnauthorizedException(
        'x-tenant-id and x-webhook-secret headers are required',
      );
    }

    // Verify webhook secret
    const workflow = await this.workflowsService.findOne(tenantId, workflowId);
    if (workflow.webhookSecret !== webhookSecret) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    return this.runsService.triggerRun(
      tenantId,
      workflowId,
      RunTriggerType.WEBHOOK,
      { triggeredBy: 'webhook' },
    );
  }
}
