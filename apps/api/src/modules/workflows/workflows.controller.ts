import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { WorkflowsService } from './workflows.service';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  ListWorkflowsQueryDto,
  RollbackDto,
} from './workflows.dto';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole } from '../../entities';
import type { AuthenticatedUser } from '../auth/auth.dto';

@Controller('workflows')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  @Post()
  @Roles(UserRole.EDITOR)
  async create(
    @Request() req: { user: AuthenticatedUser },
    @Body() dto: CreateWorkflowDto,
  ) {
    return this.workflowsService.create(req.user.tenantId, dto);
  }

  @Get()
  @Roles(UserRole.VIEWER)
  async findAll(
    @Request() req: { user: AuthenticatedUser },
    @Query() query: ListWorkflowsQueryDto,
  ) {
    return this.workflowsService.findAll(req.user.tenantId, query);
  }

  @Get(':id')
  @Roles(UserRole.VIEWER)
  async findOne(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    return this.workflowsService.findOne(req.user.tenantId, id);
  }

  @Get(':id/versions/:version')
  @Roles(UserRole.VIEWER)
  async getVersion(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    return this.workflowsService.getVersion(
      req.user.tenantId,
      id,
      parseInt(version, 10),
    );
  }

  @Put(':id')
  @Roles(UserRole.EDITOR)
  async update(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(req.user.tenantId, id, dto);
  }

  @Post(':id/rollback')
  @Roles(UserRole.EDITOR)
  @HttpCode(HttpStatus.OK)
  async rollback(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: RollbackDto,
  ) {
    return this.workflowsService.rollback(
      req.user.tenantId,
      id,
      dto.version,
    );
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Request() req: { user: AuthenticatedUser },
    @Param('id') id: string,
  ) {
    await this.workflowsService.remove(req.user.tenantId, id);
  }
}
