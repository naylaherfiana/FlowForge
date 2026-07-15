/**
 * FlowForge DAG Engine — Workflow Executor
 *
 * Executes a validated workflow definition respecting dependency order,
 * running independent steps in parallel. Handles retries and global timeout.
 * Framework-agnostic — uses event callbacks for status reporting.
 */

import type {
  WorkflowDefinition,
  StepDefinition,
  StepHandler,
  StepResult,
  WorkflowResult,
  WorkflowStatus,
  StepStatus,
  ExecutionContext,
  ExecutionEvent,
  ExecutionEventListener,
} from './types';
import { topologicalSort } from './topological-sort';
import { validateWorkflow } from './parser';
import { calculateRetryDelay, resolveRetryPolicy, sleep } from './retry';
import { StepExecutionError, WorkflowTimeoutError } from './errors';

export interface ExecutorOptions {
  /** Map of step type → handler function */
  handlers: Map<string, StepHandler>;
  /** Event listener for execution progress */
  onEvent?: ExecutionEventListener;
}

/**
 * Execute a workflow definition end-to-end.
 *
 * 1. Validates the definition
 * 2. Topologically sorts into parallel levels
 * 3. Executes each level, running all steps within a level concurrently
 * 4. Respects per-step retry policies and global timeout
 */
export async function executeWorkflow(
  definition: WorkflowDefinition,
  options: ExecutorOptions,
): Promise<WorkflowResult> {
  // Validate first
  validateWorkflow(definition);

  const levels = topologicalSort(definition.steps);
  const stepOutputs = new Map<string, unknown>();
  const stepResults = new Map<string, StepResult>();
  const startedAt = new Date();

  // Set up abort controller for global timeout
  const abortController = new AbortController();
  let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  if (definition.globalTimeoutMs) {
    timeoutTimer = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, definition.globalTimeoutMs);
  }

  const emit = (event: Omit<ExecutionEvent, 'timestamp'>) => {
    options.onEvent?.({ ...event, timestamp: new Date() });
  };

  emit({ type: 'workflow:started' });

  let workflowStatus: WorkflowStatus = 'running';
  let workflowError: string | undefined;

  try {
    for (const level of levels) {
      if (abortController.signal.aborted) break;

      // Execute all steps in this level concurrently
      const results = await Promise.allSettled(
        level.steps.map((step) =>
          executeStep(step, {
            handlers: options.handlers,
            stepOutputs,
            signal: abortController.signal,
            emit,
          }),
        ),
      );

      // Process results
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const step = level.steps[i];

        if (result.status === 'fulfilled') {
          const stepResult = result.value;
          stepResults.set(step.id, stepResult);
          if (stepResult.status === 'success') {
            stepOutputs.set(step.id, stepResult.output);
          }
        } else {
          // Step failed after all retries
          const error = result.reason;
          const stepResult: StepResult = {
            stepId: step.id,
            status: 'failed',
            error: error instanceof Error ? error.message : String(error),
            attempts:
              error instanceof StepExecutionError ? error.attempts : 1,
            startedAt: new Date(),
            completedAt: new Date(),
          };
          stepResults.set(step.id, stepResult);

          // Abort remaining steps on failure
          abortController.abort();
          workflowStatus = 'failed';
          workflowError = stepResult.error;
          break;
        }
      }

      if (workflowStatus === 'failed') break;
    }

    if (timedOut) {
      workflowStatus = 'timed_out';
      workflowError = `Workflow timed out after ${definition.globalTimeoutMs}ms`;
      emit({ type: 'workflow:timed_out', data: { timeoutMs: definition.globalTimeoutMs } });
    } else if (workflowStatus !== 'failed') {
      workflowStatus = 'completed';
      emit({ type: 'workflow:completed' });
    } else {
      emit({ type: 'workflow:failed', data: { error: workflowError } });
    }
  } catch (error) {
    workflowStatus = 'failed';
    workflowError = error instanceof Error ? error.message : String(error);
    emit({ type: 'workflow:failed', data: { error: workflowError } });
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
  }

  return {
    status: workflowStatus,
    steps: stepResults,
    startedAt,
    completedAt: new Date(),
    error: workflowError,
  };
}

// ─── Internal Step Execution ───────────────────────────────────────────────

interface StepExecutionContext {
  handlers: Map<string, StepHandler>;
  stepOutputs: Map<string, unknown>;
  signal: AbortSignal;
  emit: (event: Omit<ExecutionEvent, 'timestamp'>) => void;
}

async function executeStep(
  step: StepDefinition,
  ctx: StepExecutionContext,
): Promise<StepResult> {
  const handler = ctx.handlers.get(step.type);
  if (!handler) {
    throw new StepExecutionError(
      step.id,
      `No handler registered for step type "${step.type}"`,
      0,
    );
  }

  const retryPolicy = resolveRetryPolicy(step.retryPolicy);
  const maxAttempts = retryPolicy.maxRetries + 1; // retries + initial attempt
  const startedAt = new Date();

  ctx.emit({ type: 'step:started', stepId: step.id });

  let lastError: Error | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (ctx.signal.aborted) {
      return {
        stepId: step.id,
        status: 'failed',
        error: 'Aborted',
        startedAt,
        completedAt: new Date(),
        attempts: attempt,
      };
    }

    // Wait before retry (not on first attempt)
    if (attempt > 0) {
      ctx.emit({
        type: 'step:retrying',
        stepId: step.id,
        data: { attempt, maxAttempts },
      });

      const delay = calculateRetryDelay(attempt - 1, retryPolicy);
      try {
        await sleep(delay, ctx.signal);
      } catch {
        // Aborted during sleep
        return {
          stepId: step.id,
          status: 'failed',
          error: 'Aborted during retry delay',
          startedAt,
          completedAt: new Date(),
          attempts: attempt,
        };
      }
    }

    try {
      const executionContext: ExecutionContext = {
        stepOutputs: ctx.stepOutputs,
        signal: ctx.signal,
      };

      const output = await handler(step, executionContext);

      const result: StepResult = {
        stepId: step.id,
        status: 'success',
        output,
        startedAt,
        completedAt: new Date(),
        attempts: attempt + 1,
      };

      ctx.emit({
        type: 'step:completed',
        stepId: step.id,
        data: { output, attempts: attempt + 1 },
      });

      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  // All retries exhausted
  const finalError = new StepExecutionError(
    step.id,
    lastError?.message ?? 'Unknown error',
    maxAttempts,
  );

  ctx.emit({
    type: 'step:failed',
    stepId: step.id,
    data: { error: finalError.message, attempts: maxAttempts },
  });

  throw finalError;
}
