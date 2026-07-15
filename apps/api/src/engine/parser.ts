/**
 * FlowForge DAG Engine — Parser & Validator
 *
 * Validates workflow definitions: checks step types, detects cycles,
 * verifies dependency references, and ensures structural correctness.
 * Pure functions — no framework dependencies.
 */

import {
  type WorkflowDefinition,
  type StepDefinition,
  VALID_STEP_TYPES,
  type StepType,
} from './types';
import {
  CycleDetectedError,
  MissingDependencyError,
  InvalidStepTypeError,
  DuplicateStepIdError,
  ValidationError,
} from './errors';

/**
 * Fully validate a workflow definition.
 * Throws a descriptive error on the first issue found.
 */
export function validateWorkflow(workflow: WorkflowDefinition): void {
  validateStructure(workflow);
  validateStepIds(workflow.steps);
  validateStepTypes(workflow.steps);
  validateDependencyRefs(workflow.steps);
  validateNoCycles(workflow.steps);
  validateConditionalRefs(workflow.steps);
}

/** Basic structural validation */
function validateStructure(workflow: WorkflowDefinition): void {
  if (!workflow.name || typeof workflow.name !== 'string') {
    throw new ValidationError('Workflow must have a non-empty "name" string');
  }
  if (!Array.isArray(workflow.steps) || workflow.steps.length === 0) {
    throw new ValidationError('Workflow must have at least one step');
  }
  if (
    workflow.globalTimeoutMs !== undefined &&
    (typeof workflow.globalTimeoutMs !== 'number' || workflow.globalTimeoutMs <= 0)
  ) {
    throw new ValidationError('globalTimeoutMs must be a positive number');
  }
}

/** Ensure all step IDs are unique */
function validateStepIds(steps: StepDefinition[]): void {
  const seen = new Set<string>();
  for (const step of steps) {
    if (!step.id || typeof step.id !== 'string') {
      throw new ValidationError('Every step must have a non-empty "id" string');
    }
    if (seen.has(step.id)) {
      throw new DuplicateStepIdError(step.id);
    }
    seen.add(step.id);
  }
}

/** Ensure all step types are valid */
function validateStepTypes(steps: StepDefinition[]): void {
  for (const step of steps) {
    if (!VALID_STEP_TYPES.has(step.type as StepType)) {
      throw new InvalidStepTypeError(step.id, step.type);
    }
  }
}

/** Ensure every dependency reference points to an existing step */
function validateDependencyRefs(steps: StepDefinition[]): void {
  const stepIds = new Set(steps.map((s) => s.id));
  for (const step of steps) {
    if (!Array.isArray(step.dependsOn)) {
      throw new ValidationError(
        `Step "${step.id}" must have a "dependsOn" array (use [] for root steps)`,
      );
    }
    for (const dep of step.dependsOn) {
      if (!stepIds.has(dep)) {
        throw new MissingDependencyError(step.id, dep);
      }
    }
  }
}

/**
 * Detect cycles using DFS with three-color marking.
 * White = unvisited, Gray = in current path, Black = fully processed.
 */
function validateNoCycles(steps: StepDefinition[]): void {
  const adjacency = new Map<string, string[]>();
  for (const step of steps) {
    // Build forward edges: step depends on deps, but for cycle detection
    // we want the graph where an edge from A→B means "A must run before B"
    // i.e. if B dependsOn A, then edge A→B
    adjacency.set(step.id, []);
  }
  for (const step of steps) {
    for (const dep of step.dependsOn) {
      adjacency.get(dep)!.push(step.id);
    }
  }

  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const parent = new Map<string, string | null>();

  for (const step of steps) {
    color.set(step.id, WHITE);
    parent.set(step.id, null);
  }

  for (const step of steps) {
    if (color.get(step.id) === WHITE) {
      dfs(step.id);
    }
  }

  function dfs(u: string): void {
    color.set(u, GRAY);
    for (const v of adjacency.get(u) ?? []) {
      if (color.get(v) === GRAY) {
        // Found a cycle — reconstruct it
        const cycle = reconstructCycle(u, v, parent);
        throw new CycleDetectedError(cycle);
      }
      if (color.get(v) === WHITE) {
        parent.set(v, u);
        dfs(v);
      }
    }
    color.set(u, BLACK);
  }
}

/** Reconstruct the cycle path for error reporting */
function reconstructCycle(
  from: string,
  to: string,
  parent: Map<string, string | null>,
): string[] {
  const cycle: string[] = [to, from];
  let current = from;
  while (current !== to) {
    const p = parent.get(current);
    if (p === null || p === undefined) break;
    cycle.push(p);
    current = p;
  }
  cycle.reverse();
  return cycle;
}

/** Ensure conditional step references (onTrue/onFalse) point to valid steps */
function validateConditionalRefs(steps: StepDefinition[]): void {
  const stepIds = new Set(steps.map((s) => s.id));
  for (const step of steps) {
    if (step.type === 'conditional') {
      const config = step.config as { onTrue?: string; onFalse?: string };
      if (config.onTrue && !stepIds.has(config.onTrue)) {
        throw new ValidationError(
          `Conditional step "${step.id}" references non-existent onTrue target "${config.onTrue}"`,
        );
      }
      if (config.onFalse && !stepIds.has(config.onFalse)) {
        throw new ValidationError(
          `Conditional step "${step.id}" references non-existent onFalse target "${config.onFalse}"`,
        );
      }
    }
  }
}
