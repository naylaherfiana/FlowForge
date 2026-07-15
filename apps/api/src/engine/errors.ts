/**
 * FlowForge DAG Engine — Error Types
 *
 * Explicit error classes so the API layer can map them to proper HTTP status codes.
 */

export class EngineError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

/** Thrown when a workflow definition contains a cycle */
export class CycleDetectedError extends EngineError {
  constructor(
    public readonly cycle: string[],
  ) {
    super(
      `Cycle detected in workflow: ${cycle.join(' → ')}`,
      'CYCLE_DETECTED',
    );
    this.name = 'CycleDetectedError';
  }
}

/** Thrown when a step references a dependency that doesn't exist */
export class MissingDependencyError extends EngineError {
  constructor(
    public readonly stepId: string,
    public readonly missingDependency: string,
  ) {
    super(
      `Step "${stepId}" depends on "${missingDependency}" which does not exist`,
      'MISSING_DEPENDENCY',
    );
    this.name = 'MissingDependencyError';
  }
}

/** Thrown when a step has an invalid type */
export class InvalidStepTypeError extends EngineError {
  constructor(
    public readonly stepId: string,
    public readonly invalidType: string,
  ) {
    super(
      `Step "${stepId}" has invalid type "${invalidType}". Valid types: http, script, delay, conditional`,
      'INVALID_STEP_TYPE',
    );
    this.name = 'InvalidStepTypeError';
  }
}

/** Thrown when step IDs are not unique */
export class DuplicateStepIdError extends EngineError {
  constructor(
    public readonly duplicateId: string,
  ) {
    super(
      `Duplicate step ID: "${duplicateId}"`,
      'DUPLICATE_STEP_ID',
    );
    this.name = 'DuplicateStepIdError';
  }
}

/** Thrown when a workflow definition is structurally invalid */
export class ValidationError extends EngineError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

/** Thrown when a step fails after exhausting all retries */
export class StepExecutionError extends EngineError {
  constructor(
    public readonly stepId: string,
    public readonly originalError: string,
    public readonly attempts: number,
  ) {
    super(
      `Step "${stepId}" failed after ${attempts} attempt(s): ${originalError}`,
      'STEP_EXECUTION_FAILED',
    );
    this.name = 'StepExecutionError';
  }
}

/** Thrown when the global workflow timeout is exceeded */
export class WorkflowTimeoutError extends EngineError {
  constructor(
    public readonly timeoutMs: number,
  ) {
    super(
      `Workflow timed out after ${timeoutMs}ms`,
      'WORKFLOW_TIMEOUT',
    );
    this.name = 'WorkflowTimeoutError';
  }
}
