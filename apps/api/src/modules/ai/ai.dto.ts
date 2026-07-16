import { IsString, MinLength, IsOptional, IsNumber, Min, Max } from 'class-validator';

export class GenerateDagDto {
  @IsString()
  @MinLength(10, { message: 'Description must be at least 10 characters' })
  description!: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20)
  maxSteps?: number;
}
