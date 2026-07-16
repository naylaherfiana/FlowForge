/**
 * FlowForge — Parser Unit Tests
 *
 * Tests cycle detection, missing dependency refs, invalid step types,
 * duplicate IDs, and structural validation.
 */

import { validateWorkflow } from '../parser';
import {
  CycleDetectedError,
  MissingDependencyError,
  InvalidStepTypeError,
  DuplicateStepIdError,
  ValidationError,
} from '../errors';
import type { WorkflowDefinition } from '../types';

// ─── Helpers ────────────────────────────────────────────────────────────────

function validWorkflow(
  overrides?: Partial<WorkflowDefinition>,
): WorkflowDefinition {
  return {
    name: 'test-workflow',
    steps: [
      {
        id: 'step-1',
        name: 'Fetch Data',
        type: 'http',
        config: { url: 'https://api.example.com', method: 'GET' },
        dependsOn: [],
      },
      {
        id: 'step-2',
        name: 'Process Data',
        type: 'script',
        config: { script: 'console.log("done")' },
        dependsOn: ['step-1'],
      },
    ],
    ...overrides,
  };
}

// ─── Valid Workflows ────────────────────────────────────────────────────────

describe('Parser — valid workflows', () => {
  it('should accept a simple linear workflow', () => {
    expect(() => validateWorkflow(validWorkflow())).not.toThrow();
  });

  it('should accept a workflow with parallel root steps', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: [],
        },
        {
          id: 'b',
          name: 'B',
          type: 'http',
          config: { url: 'http://b.com', method: 'POST' },
          dependsOn: [],
        },
        {
          id: 'c',
          name: 'C',
          type: 'script',
          config: { script: 'merge()' },
          dependsOn: ['a', 'b'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).not.toThrow();
  });

  it('should accept a workflow with all four step types', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'fetch',
          name: 'Fetch',
          type: 'http',
          config: { url: 'http://x.com', method: 'GET' },
          dependsOn: [],
        },
        {
          id: 'wait',
          name: 'Wait',
          type: 'delay',
          config: { durationMs: 5000 },
          dependsOn: ['fetch'],
        },
        {
          id: 'check',
          name: 'Check',
          type: 'conditional',
          config: { expression: 'output.status === 200', onTrue: 'run' },
          dependsOn: ['wait'],
        },
        {
          id: 'run',
          name: 'Run Script',
          type: 'script',
          config: { script: 'process()' },
          dependsOn: ['check'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).not.toThrow();
  });

  it('should accept a single-step workflow', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'only',
          name: 'Only Step',
          type: 'http',
          config: { url: 'http://x.com', method: 'GET' },
          dependsOn: [],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).not.toThrow();
  });

  it('should accept a workflow with globalTimeoutMs', () => {
    const wf = validWorkflow({ globalTimeoutMs: 30000 });
    expect(() => validateWorkflow(wf)).not.toThrow();
  });
});

// ─── Cycle Detection ────────────────────────────────────────────────────────

describe('Parser — cycle detection', () => {
  it('should reject a direct self-loop', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['a'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(CycleDetectedError);
  });

  it('should reject a simple A→B→A cycle', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['b'],
        },
        {
          id: 'b',
          name: 'B',
          type: 'http',
          config: { url: 'http://b.com', method: 'GET' },
          dependsOn: ['a'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(CycleDetectedError);
  });

  it('should reject a longer A→B→C→A cycle', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['c'],
        },
        {
          id: 'b',
          name: 'B',
          type: 'script',
          config: { script: 'run()' },
          dependsOn: ['a'],
        },
        {
          id: 'c',
          name: 'C',
          type: 'delay',
          config: { durationMs: 1000 },
          dependsOn: ['b'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(CycleDetectedError);
  });

  it('should include the cycle path in the error', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['b'],
        },
        {
          id: 'b',
          name: 'B',
          type: 'http',
          config: { url: 'http://b.com', method: 'GET' },
          dependsOn: ['a'],
        },
      ],
    });
    try {
      validateWorkflow(wf);
      fail('Expected CycleDetectedError');
    } catch (e) {
      expect(e).toBeInstanceOf(CycleDetectedError);
      expect((e as CycleDetectedError).cycle.length).toBeGreaterThanOrEqual(2);
    }
  });
});

// ─── Missing Dependencies ───────────────────────────────────────────────────

describe('Parser — missing dependencies', () => {
  it('should reject a step that depends on a non-existent step', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['ghost'],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(MissingDependencyError);
  });

  it('should include the missing dependency in the error', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: ['nonexistent'],
        },
      ],
    });
    try {
      validateWorkflow(wf);
      fail('Expected MissingDependencyError');
    } catch (e) {
      expect(e).toBeInstanceOf(MissingDependencyError);
      expect((e as MissingDependencyError).missingDependency).toBe(
        'nonexistent',
      );
    }
  });
});

// ─── Invalid Step Types ─────────────────────────────────────────────────────

describe('Parser — invalid step types', () => {
  it('should reject an unknown step type', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'email' as never,
          config: {} as any,
          dependsOn: [],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(InvalidStepTypeError);
  });

  it('should include the invalid type in the error', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'a',
          name: 'A',
          type: 'ftp' as never,
          config: {} as any,
          dependsOn: [],
        },
      ],
    });
    try {
      validateWorkflow(wf);
      fail('Expected InvalidStepTypeError');
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidStepTypeError);
      expect((e as InvalidStepTypeError).invalidType).toBe('ftp');
    }
  });
});

// ─── Duplicate Step IDs ─────────────────────────────────────────────────────

describe('Parser — duplicate step IDs', () => {
  it('should reject duplicate step IDs', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'dup',
          name: 'A',
          type: 'http',
          config: { url: 'http://a.com', method: 'GET' },
          dependsOn: [],
        },
        {
          id: 'dup',
          name: 'B',
          type: 'http',
          config: { url: 'http://b.com', method: 'GET' },
          dependsOn: [],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(DuplicateStepIdError);
  });
});

// ─── Structural Validation ──────────────────────────────────────────────────

describe('Parser — structural validation', () => {
  it('should reject an empty name', () => {
    const wf = validWorkflow({ name: '' });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });

  it('should reject an empty steps array', () => {
    const wf = validWorkflow({ steps: [] });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });

  it('should reject negative globalTimeoutMs', () => {
    const wf = validWorkflow({ globalTimeoutMs: -1000 });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });

  it('should reject zero globalTimeoutMs', () => {
    const wf = validWorkflow({ globalTimeoutMs: 0 });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });
});

// ─── Conditional Step Validation ────────────────────────────────────────────

describe('Parser — conditional step refs', () => {
  it('should reject a conditional with non-existent onTrue target', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'check',
          name: 'Check',
          type: 'conditional',
          config: { expression: 'true', onTrue: 'ghost' },
          dependsOn: [],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });

  it('should reject a conditional with non-existent onFalse target', () => {
    const wf = validWorkflow({
      steps: [
        {
          id: 'check',
          name: 'Check',
          type: 'conditional',
          config: { expression: 'true', onTrue: 'ok', onFalse: 'ghost' },
          dependsOn: [],
        },
        {
          id: 'ok',
          name: 'OK',
          type: 'http',
          config: { url: 'http://x.com', method: 'GET' },
          dependsOn: [],
        },
      ],
    });
    expect(() => validateWorkflow(wf)).toThrow(ValidationError);
  });
});
