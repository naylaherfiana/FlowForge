/**
 * FlowForge DAG Engine — Topological Sort
 *
 * Kahn's algorithm: produces a valid execution order for the DAG.
 * Returns steps grouped by "level" — steps in the same level can run in parallel.
 */

import type { StepDefinition } from './types';

export interface TopologicalLevel {
  /** Steps that can execute in parallel at this level */
  steps: StepDefinition[];
}

/**
 * Topologically sort a (validated) list of steps using Kahn's algorithm.
 * Returns an array of levels; steps within each level have no mutual dependencies
 * and can be executed in parallel.
 *
 * Precondition: the steps must have already been validated (no cycles, valid refs).
 */
export function topologicalSort(steps: StepDefinition[]): TopologicalLevel[] {
  const stepMap = new Map<string, StepDefinition>();
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>(); // step → steps that depend on it

  // Initialize
  for (const step of steps) {
    stepMap.set(step.id, step);
    inDegree.set(step.id, step.dependsOn.length);
    dependents.set(step.id, []);
  }

  // Build reverse adjacency (which steps does each step unlock)
  for (const step of steps) {
    for (const dep of step.dependsOn) {
      dependents.get(dep)!.push(step.id);
    }
  }

  // Start with steps that have no dependencies (in-degree 0)
  let currentLevel: string[] = [];
  for (const [id, degree] of inDegree) {
    if (degree === 0) {
      currentLevel.push(id);
    }
  }

  const levels: TopologicalLevel[] = [];

  while (currentLevel.length > 0) {
    // All steps in currentLevel can run in parallel
    levels.push({
      steps: currentLevel.map((id) => stepMap.get(id)!),
    });

    const nextLevel: string[] = [];
    for (const id of currentLevel) {
      for (const dependent of dependents.get(id)!) {
        const newDegree = inDegree.get(dependent)! - 1;
        inDegree.set(dependent, newDegree);
        if (newDegree === 0) {
          nextLevel.push(dependent);
        }
      }
    }
    currentLevel = nextLevel;
  }

  return levels;
}

/**
 * Flatten topological levels into a single ordered list.
 * Useful when you just need a linear execution order.
 */
export function flattenTopologicalOrder(
  levels: TopologicalLevel[],
): StepDefinition[] {
  return levels.flatMap((level) => level.steps);
}
