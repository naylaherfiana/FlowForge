import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiService } from '../ai.service';

describe('AiService — Fallback DAG Generator', () => {
  let service: AiService;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: ConfigService,
          useValue: {
            // No API key → forces fallback mode
            get: jest.fn().mockReturnValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  it('should generate a DAG with fetch step from "fetch" keyword', async () => {
    const result = await service.generateDag('Fetch user data from the API and process it');
    expect(result.steps.length).toBeGreaterThanOrEqual(1);
    expect(result.steps.some(s => s.type === 'http')).toBe(true);
    expect(result.name).toBeTruthy();
  });

  it('should generate a DAG with notify step from "send notification" keyword', async () => {
    const result = await service.generateDag('Send notification to team members about the update');
    expect(result.steps.some(s => s.id === 'notify')).toBe(true);
  });

  it('should generate a DAG with delay step from "wait" keyword', async () => {
    const result = await service.generateDag('Wait for 5 seconds then continue with the next task in the pipeline');
    expect(result.steps.some(s => s.type === 'delay')).toBe(true);
  });

  it('should generate a multi-step DAG with proper dependencies', async () => {
    const result = await service.generateDag(
      'Fetch data from API, transform the results, and save to database',
    );
    expect(result.steps.length).toBeGreaterThanOrEqual(2);

    // Second step should depend on first
    const secondStep = result.steps[1];
    expect(secondStep.dependsOn.length).toBe(1);
    expect(secondStep.dependsOn[0]).toBe(result.steps[0].id);
  });

  it('should generate at least one step even for vague descriptions', async () => {
    const result = await service.generateDag('Do something interesting with the system');
    expect(result.steps.length).toBeGreaterThanOrEqual(1);
  });

  it('should respect maxSteps parameter', async () => {
    const result = await service.generateDag(
      'Fetch data, transform it, validate it, process it, save it, notify team, deploy, and update dashboard',
      3,
    );
    expect(result.steps.length).toBeLessThanOrEqual(3);
  });

  it('should generate valid workflow definitions (pass parser validation)', async () => {
    // The service internally validates — if this doesn't throw, validation passed
    const result = await service.generateDag('Retrieve report data and email it to the manager');
    expect(result.name).toBeTruthy();
    expect(result.steps.length).toBeGreaterThan(0);
    expect(result.globalTimeoutMs).toBe(300000);

    // Every step should have required fields
    for (const step of result.steps) {
      expect(step.id).toBeTruthy();
      expect(step.name).toBeTruthy();
      expect(['http', 'script', 'delay', 'conditional']).toContain(step.type);
      expect(Array.isArray(step.dependsOn)).toBe(true);
    }
  });

  it('should set a descriptive name derived from the description', async () => {
    const result = await service.generateDag('Fetch user data from the external API');
    expect(result.name).toMatch(/fetch/i);
  });
});
