/**
 * FlowForge — Topological Sort Unit Tests
 */

import { topologicalSort, flattenTopologicalOrder } from '../topological-sort';
import type { StepDefinition } from '../types';

function makeStep(
  id: string,
  dependsOn: string[] = [],
): StepDefinition {
  return {
    id,
    name: id,
    type: 'http',
    config: { url: `http://${id}.com`, method: 'GET' as const },
    dependsOn,
  };
}

describe('Topological Sort', () => {
  it('should return a single level for independent steps', () => {
    const steps = [makeStep('a'), makeStep('b'), makeStep('c')];
    const levels = topologicalSort(steps);
    expect(levels).toHaveLength(1);
    expect(levels[0].steps).toHaveLength(3);
  });

  it('should return sequential levels for a linear chain', () => {
    const steps = [
      makeStep('a'),
      makeStep('b', ['a']),
      makeStep('c', ['b']),
    ];
    const levels = topologicalSort(steps);
    expect(levels).toHaveLength(3);
    expect(levels[0].steps[0].id).toBe('a');
    expect(levels[1].steps[0].id).toBe('b');
    expect(levels[2].steps[0].id).toBe('c');
  });

  it('should group parallel steps into the same level', () => {
    // Diamond: a → (b, c) → d
    const steps = [
      makeStep('a'),
      makeStep('b', ['a']),
      makeStep('c', ['a']),
      makeStep('d', ['b', 'c']),
    ];
    const levels = topologicalSort(steps);
    expect(levels).toHaveLength(3);
    expect(levels[0].steps.map((s) => s.id)).toEqual(['a']);
    expect(levels[1].steps.map((s) => s.id).sort()).toEqual(['b', 'c']);
    expect(levels[2].steps.map((s) => s.id)).toEqual(['d']);
  });

  it('should handle complex DAGs correctly', () => {
    // a → b → d
    // a → c → d
    // c → e
    const steps = [
      makeStep('a'),
      makeStep('b', ['a']),
      makeStep('c', ['a']),
      makeStep('d', ['b', 'c']),
      makeStep('e', ['c']),
    ];
    const levels = topologicalSort(steps);
    // Level 0: a, Level 1: b,c, Level 2: d,e
    expect(levels).toHaveLength(3);

    const flatOrder = flattenTopologicalOrder(levels);
    // a must come before b, c; b and c must come before d; c must come before e
    const indexOf = (id: string) => flatOrder.findIndex((s) => s.id === id);
    expect(indexOf('a')).toBeLessThan(indexOf('b'));
    expect(indexOf('a')).toBeLessThan(indexOf('c'));
    expect(indexOf('b')).toBeLessThan(indexOf('d'));
    expect(indexOf('c')).toBeLessThan(indexOf('d'));
    expect(indexOf('c')).toBeLessThan(indexOf('e'));
  });
});
