import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole } from '../../entities';
import { AiService } from './ai.service';
import { GenerateDagDto } from './ai.dto';
import type { AuthenticatedUser } from '../auth/auth.dto';

@Controller('ai')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('generate-dag')
  @Roles(UserRole.EDITOR)
  async generateDag(
    @Request() req: { user: AuthenticatedUser },
    @Body() dto: GenerateDagDto,
  ) {
    const definition = await this.aiService.generateDag(
      dto.description,
      dto.maxSteps,
    );
    return {
      definition,
      message: 'DAG generated successfully. Review and create a workflow with this definition.',
    };
  }
}
