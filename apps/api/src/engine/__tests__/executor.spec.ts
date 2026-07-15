/**
 * FlowForge — Executor Unit Tests
 *
 * Tests parallel/sequential execution, retry logic with exponential backoff,
 * global workflow timeout, and step failure propagation.
 */

import { executeWorkflow } from '../executor';
import type {
  WorkflowDefinition,
  StepDefinition,
  StepHandler,
} from '../types';
import { StepExecutionError, WorkflowTimeoutError } from '../errors';

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeStep(
  id: string,
  dependsOn: string[] = [],
  overrides?: Partial<StepDefinition>,
): StepDefinition {
  return {
    id,
    name: id,
    type: 'http',
    config: { url: `http://${id}.com`, method: 'GET' as const },
    dependsOn,
    ...overrides,
  };
}

function makeWorkflow(
  steps: StepDefinition[],
  overrides?: Partial<WorkflowDefinition>,
): WorkflowDefinition {
  return { name: 'test-workflow', steps, ...overrides };
}

/** Handler that resolves with the step id as output */
const successHandler: StepHandler = async (step) => {
  return { result: step.id };
};

/** Handler that tracks execution order */
function trackingHandler(log: string[]): StepHandler {
  return async (step) => {
    log.push(step.id);
    return { result: step.id };
  };
}

/** Handler that fails a certain number of times then succeeds */
function failThenSucceedHandler(
  failCount: number,
  callTracker: Map<string, number>,
): StepHandler {
  return async (step) => {
    const currentCount = callTracker.get(step.id) ?? 0;
    callTracker.set(step.id, currentCount + 1);
    if (currentCount < failCount) {
      throw new Error(`Attempt ${currentCount + 1} failed`);
    }
    return { result: 'success' };
  };
}

function makeHandlers(...types: string[]): Map<string, StepHandler> {
  const map = new Map<string, StepHandler>();
  for (const type of types) {
    map.set(type, successHandler);
  }
  return map;
}

// ─── Basic Execution ────────────────────────────────────────────────────────

describe('Executor — basic execution', () => {
  it('should execute a single-step workflow', async () => {
    const wf = makeWorkflow([makeStep('only')]);
    const result = await executeWorkflow(wf, {
      handlers: makeHandlers('http'),
    });

    expect(result.status).toBe('completed');
    expect(result.steps.get('only')?.status).toBe('success');
    expect(result.steps.get('only')?.output).toEqual({ result: 'only' });
  });

  it('should execute a linear chain in order', async () => {
    const log: string[] = [];
    const wf = makeWorkflow([
      makeStep('a'),
      makeStep('b', ['a']),
      makeStep('c', ['b']),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', trackingHandler(log));

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('completed');
    expect(log).toEqual(['a', 'b', 'c']);
  });

  it('should provide upstream outputs in execution context', async () => {
    const wf = makeWorkflow([
      makeStep('a'),
      makeStep('b', ['a']),
    ]);

    let capturedOutputs: Map<string, unknown> | undefined;
    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (step, ctx) => {
      if (step.id === 'b') {
        capturedOutputs = new Map(ctx.stepOutputs);
      }
      return { data: step.id };
    });

    await executeWorkflow(wf, { handlers });

    expect(capturedOutputs).toBeDefined();
    expect(capturedOutputs?.get('a')).toEqual({ data: 'a' });
  });
});

// ─── Parallel Execution ─────────────────────────────────────────────────────

describe('Executor — parallel execution', () => {
  it('should execute independent steps in parallel', async () => {
    const startTimes = new Map<string, number>();
    const wf = makeWorkflow([
      makeStep('a'),
      makeStep('b'),
      makeStep('c'),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (step) => {
      startTimes.set(step.id, Date.now());
      await new Promise((r) => setTimeout(r, 50));
      return { result: step.id };
    });

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('completed');

    // All three should start within ~10ms of each other (parallel)
    const times = [...startTimes.values()];
    const spread = Math.max(...times) - Math.min(...times);
    expect(spread).toBeLessThan(40); // generous margin for CI
  });

  it('should wait for all parallel steps before proceeding to next level', async () => {
    const log: string[] = [];
    // Diamond: a → (b, c) → d
    const wf = makeWorkflow([
      makeStep('a'),
      makeStep('b', ['a']),
      makeStep('c', ['a']),
      makeStep('d', ['b', 'c']),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (step) => {
      // b takes longer than c
      if (step.id === 'b') await new Promise((r) => setTimeout(r, 50));
      log.push(step.id);
      return { result: step.id };
    });

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('completed');
    // d must come after both b and c
    const dIndex = log.indexOf('d');
    expect(dIndex).toBeGreaterThan(log.indexOf('b'));
    expect(dIndex).toBeGreaterThan(log.indexOf('c'));
  });
});

// ─── Retry Logic ────────────────────────────────────────────────────────────

describe('Executor — retry logic', () => {
  it('should retry a failing step and succeed', async () => {
    const callTracker = new Map<string, number>();
    const wf = makeWorkflow([
      makeStep('flaky', [], {
        retryPolicy: {
          maxRetries: 3,
          initialDelayMs: 10, // fast for tests
          maxDelayMs: 50,
        },
      }),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', failThenSucceedHandler(2, callTracker));

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('completed');
    expect(result.steps.get('flaky')?.status).toBe('success');
    expect(result.steps.get('flaky')?.attempts).toBe(3); // 2 failures + 1 success
    expect(callTracker.get('flaky')).toBe(3);
  });

  it('should fail after exhausting all retries', async () => {
    const callTracker = new Map<string, number>();
    const wf = makeWorkflow([
      makeStep('doomed', [], {
        retryPolicy: {
          maxRetries: 2,
          initialDelayMs: 10,
        },
      }),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', failThenSucceedHandler(10, callTracker)); // always fails

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('failed');
    expect(result.steps.get('doomed')?.status).toBe('failed');
    expect(callTracker.get('doomed')).toBe(3); // 1 initial + 2 retries
  });

  it('should use default retry policy when none specified', async () => {
    const callTracker = new Map<string, number>();
    const wf = makeWorkflow([makeStep('default-retry')]);

    // Override to make default retries fast
    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (step) => {
      const count = callTracker.get(step.id) ?? 0;
      callTracker.set(step.id, count + 1);
      if (count < 1) throw new Error('first attempt fails');
      return { result: 'ok' };
    });

    const result = await executeWorkflow(wf, { handlers });

    // Default policy allows 3 retries, so 2 total attempts should succeed
    expect(result.status).toBe('completed');
  });

  it('should emit retrying events', async () => {
    const events: string[] = [];
    const callTracker = new Map<string, number>();
    const wf = makeWorkflow([
      makeStep('flaky', [], {
        retryPolicy: { maxRetries: 2, initialDelayMs: 10 },
      }),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', failThenSucceedHandler(1, callTracker));

    await executeWorkflow(wf, {
      handlers,
      onEvent: (e) => events.push(e.type),
    });

    expect(events).toContain('step:retrying');
    expect(events).toContain('step:completed');
  });
});

// ─── Retry Delay Calculation ────────────────────────────────────────────────

describe('Executor — retry delay calculation', () => {
  it('should cap delay at maxDelayMs', () => {
    // Import directly for unit testing the calculation
    const { calculateRetryDelay } = require('../retry');
    const policy = {
      maxRetries: 5,
      initialDelayMs: 1000,
      maxDelayMs: 5000,
      backoffMultiplier: 2,
    };

    // attempt 0: 1000ms, attempt 1: 2000ms, attempt 2: 4000ms, attempt 3: 5000ms (capped)
    expect(calculateRetryDelay(0, policy)).toBe(1000);
    expect(calculateRetryDelay(1, policy)).toBe(2000);
    expect(calculateRetryDelay(2, policy)).toBe(4000);
    expect(calculateRetryDelay(3, policy)).toBe(5000); // capped
    expect(calculateRetryDelay(10, policy)).toBe(5000); // still capped
  });
});

// ─── Global Timeout ─────────────────────────────────────────────────────────

describe('Executor — global timeout', () => {
  it('should time out a long-running workflow', async () => {
    const wf = makeWorkflow(
      [makeStep('slow')],
      { globalTimeoutMs: 100 },
    );

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (_step, ctx) => {
      // Run longer than the timeout
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        ctx.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
      return {};
    });

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('timed_out');
  }, 10000);

  it('should not time out a fast workflow', async () => {
    const wf = makeWorkflow(
      [makeStep('fast')],
      { globalTimeoutMs: 5000 },
    );

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async () => ({ result: 'quick' }));

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('completed');
  });
});

// ─── Event Emission ─────────────────────────────────────────────────────────

describe('Executor — events', () => {
  it('should emit workflow and step lifecycle events', async () => {
    const events: string[] = [];
    const wf = makeWorkflow([makeStep('a'), makeStep('b', ['a'])]);

    await executeWorkflow(wf, {
      handlers: makeHandlers('http'),
      onEvent: (e) => events.push(e.type),
    });

    expect(events).toContain('workflow:started');
    expect(events).toContain('step:started');
    expect(events).toContain('step:completed');
    expect(events).toContain('workflow:completed');
  });

  it('should emit step:failed when a step fails', async () => {
    const events: string[] = [];
    const wf = makeWorkflow([
      makeStep('fail', [], {
        retryPolicy: { maxRetries: 0, initialDelayMs: 10 },
      }),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async () => {
      throw new Error('boom');
    });

    await executeWorkflow(wf, {
      handlers,
      onEvent: (e) => events.push(e.type),
    });

    expect(events).toContain('step:failed');
    expect(events).toContain('workflow:failed');
  });
});

// ─── Failure Propagation ────────────────────────────────────────────────────

describe('Executor — failure propagation', () => {
  it('should abort downstream steps when an upstream step fails', async () => {
    const log: string[] = [];
    const wf = makeWorkflow([
      makeStep('a', [], {
        retryPolicy: { maxRetries: 0, initialDelayMs: 10 },
      }),
      makeStep('b', ['a']),
    ]);

    const handlers = new Map<string, StepHandler>();
    handlers.set('http', async (step) => {
      log.push(step.id);
      if (step.id === 'a') throw new Error('fail');
      return {};
    });

    const result = await executeWorkflow(wf, { handlers });

    expect(result.status).toBe('failed');
    expect(log).toContain('a');
    expect(log).not.toContain('b'); // b should never execute
  });
});
