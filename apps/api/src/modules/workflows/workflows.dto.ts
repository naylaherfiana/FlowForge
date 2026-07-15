import {
  IsString,
  IsOptional,
  IsArray,
  ValidateNested,
  IsEnum,
  IsNumber,
  IsObject,
  Min,
  MinLength,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

// ─── Step Configuration DTOs ────────────────────────────────────────────────

class RetryPolicyDto {
  @IsNumber()
  @Min(0)
  maxRetries!: number;

  @IsNumber()
  @Min(100)
  initialDelayMs!: number;

  @IsOptional()
  @IsNumber()
  @Min(100)
  maxDelayMs?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  backoffMultiplier?: number;
}

class StepDefinitionDto {
  @IsString()
  @MinLength(1)
  id!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsEnum(['http', 'script', 'delay', 'conditional'])
  type!: 'http' | 'script' | 'delay' | 'conditional';

  @IsObject()
  config!: Record<string, unknown>;

  @IsArray()
  @IsString({ each: true })
  dependsOn!: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => RetryPolicyDto)
  retryPolicy?: RetryPolicyDto;
}

// ─── Workflow DTOs ──────────────────────────────────────────────────────────

export class CreateWorkflowDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StepDefinitionDto)
  steps!: StepDefinitionDto[];

  @IsOptional()
  @IsNumber()
  @Min(1000)
  globalTimeoutMs?: number;

  @IsOptional()
  @IsString()
  cronExpression?: string;

  @IsOptional()
  @IsString()
  changeNote?: string;
}

export class UpdateWorkflowDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StepDefinitionDto)
  steps?: StepDefinitionDto[];

  @IsOptional()
  @IsNumber()
  @Min(1000)
  globalTimeoutMs?: number;

  @IsOptional()
  @IsString()
  cronExpression?: string;

  @IsOptional()
  @IsString()
  changeNote?: string;
}

export class ListWorkflowsQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number;
}

export class RollbackDto {
  @IsNumber()
  @Min(1)
  version!: number;
}
