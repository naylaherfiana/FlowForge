/**
 * FlowForge DAG Engine — Type Definitions
 *
 * Framework-agnostic types for workflow definitions, step configurations,
 * and execution state. No NestJS dependencies.
 */

// ─── Step Types ─────────────────────────────────────────────────────────────

export type StepType = 'http' | 'script' | 'delay' | 'conditional';

export const VALID_STEP_TYPES: ReadonlySet<StepType> = new Set([
  'http',
  'script',
  'delay',
  'conditional',
]);

// ─── Step Configurations ────────────────────────────────────────────────────

export interface HttpStepConfig {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

export interface ScriptStepConfig {
  script: string;
  language?: 'javascript' | 'python' | 'shell';
}

export interface DelayStepConfig {
  durationMs: number;
}

export interface ConditionalStepConfig {
  /** A simple expression string evaluated against step outputs */
  expression: string;
  /** Step ID to activate when condition is true */
  onTrue: string;
  /** Step ID to activate when condition is false (optional — if omitted, that branch is skipped) */
  onFalse?: string;
}

export type StepConfig =
  | HttpStepConfig
  | ScriptStepConfig
  | DelayStepConfig
  | ConditionalStepConfig;

// ─── Retry Policy ───────────────────────────────────────────────────────────

export interface RetryPolicy {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs?: number;
  backoffMultiplier?: number; // default: 2
}

// ─── Step Definition ────────────────────────────────────────────────────────

export interface StepDefinition {
  id: string;
  name: string;
  type: StepType;
  config: StepConfig;
  dependsOn: string[];
  retryPolicy?: RetryPolicy;
}

// ─── Workflow Definition ────────────────────────────────────────────────────

export interface WorkflowDefinition {
  name: string;
  description?: string;
  steps: StepDefinition[];
  globalTimeoutMs?: number;
}

// ─── Execution State ────────────────────────────────────────────────────────

export type StepStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'failed'
  | 'skipped'
  | 'retrying';

export type WorkflowStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'timed_out';

export interface StepResult {
  stepId: string;
  status: StepStatus;
  output?: unknown;
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
  attempts: number;
}

export interface WorkflowResult {
  status: WorkflowStatus;
  steps: Map<string, StepResult>;
  startedAt: Date;
  completedAt?: Date;
  error?: string;
}

// ─── Step Handler ───────────────────────────────────────────────────────────

/**
 * A step handler executes a single step and returns its output.
 * Throw an error to signal failure (triggers retry if configured).
 */
export type StepHandler = (
  step: StepDefinition,
  context: ExecutionContext,
) => Promise<unknown>;

export interface ExecutionContext {
  /** Outputs from completed upstream steps, keyed by step ID */
  stepOutputs: Map<string, unknown>;
  /** Abort signal for timeout/cancellation */
  signal: AbortSignal;
}

// ─── Execution Events ──────────────────────────────────────────────────────

export type ExecutionEventType =
  | 'workflow:started'
  | 'workflow:completed'
  | 'workflow:failed'
  | 'workflow:timed_out'
  | 'step:started'
  | 'step:completed'
  | 'step:failed'
  | 'step:retrying'
  | 'step:skipped';

export interface ExecutionEvent {
  type: ExecutionEventType;
  timestamp: Date;
  stepId?: string;
  data?: unknown;
}

export type ExecutionEventListener = (event: ExecutionEvent) => void;
