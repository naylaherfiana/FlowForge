import { useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  type Edge,
  Position,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { WorkflowDefinition } from '../api';

interface DagViewerProps {
  definition: WorkflowDefinition;
  stepStatuses?: Record<string, string>;
}

/**
 * Renders a DAG workflow definition using ReactFlow.
 * Steps are automatically laid out in topological levels.
 */
export default function DagViewer({ definition, stepStatuses }: DagViewerProps) {
  const { nodes, edges } = useMemo(() => {
    return buildGraph(definition, stepStatuses);
  }, [definition, stepStatuses]);

  return (
    <div className="dag-container">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        attributionPosition="bottom-left"
        proOptions={{ hideAttribution: true }}
        nodesDraggable={true}
        nodesConnectable={false}
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: false,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { stroke: '#3a3a4e', strokeWidth: 2 },
        }}
      >
        <Background gap={20} size={1} color="#1a1a24" />
        <Controls
          style={{
            background: '#1e1e2a',
            border: '1px solid #2a2a3a',
            borderRadius: 10,
          }}
        />
      </ReactFlow>
    </div>
  );
}

// ─── Graph Layout ───────────────────────────────────────────────────────

function buildGraph(
  definition: WorkflowDefinition,
  stepStatuses?: Record<string, string>,
): { nodes: Node[]; edges: Edge[] } {
  const steps = definition.steps;
  const stepMap = new Map(steps.map((s) => [s.id, s]));

  // Compute levels using topological sort (Kahn's)
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const step of steps) {
    inDegree.set(step.id, step.dependsOn.length);
    dependents.set(step.id, []);
  }
  for (const step of steps) {
    for (const dep of step.dependsOn) {
      dependents.get(dep)?.push(step.id);
    }
  }

  const levels: string[][] = [];
  let current = steps.filter((s) => s.dependsOn.length === 0).map((s) => s.id);

  while (current.length > 0) {
    levels.push(current);
    const next: string[] = [];
    for (const id of current) {
      for (const dep of dependents.get(id) ?? []) {
        const newDegree = (inDegree.get(dep) ?? 1) - 1;
        inDegree.set(dep, newDegree);
        if (newDegree === 0) next.push(dep);
      }
    }
    current = next;
  }

  // Position nodes
  const NODE_WIDTH = 180;
  const NODE_HEIGHT = 70;
  const H_GAP = 80;
  const V_GAP = 40;

  const nodes: Node[] = [];
  const levelStepMap = new Map<string, { level: number; index: number }>();

  for (let l = 0; l < levels.length; l++) {
    const levelSteps = levels[l];
    const totalWidth = levelSteps.length * NODE_WIDTH + (levelSteps.length - 1) * V_GAP;
    const startX = -totalWidth / 2;

    for (let i = 0; i < levelSteps.length; i++) {
      const id = levelSteps[i];
      const step = stepMap.get(id)!;
      const status = stepStatuses?.[id] ?? 'pending';

      levelStepMap.set(id, { level: l, index: i });

      const statusColors: Record<string, string> = {
        success: '#00e676',
        running: '#40c4ff',
        failed: '#ff5252',
        pending: '#2a2a3a',
        skipped: '#4a4a5a',
        retrying: '#ffc107',
      };

      const typeIcons: Record<string, string> = {
        http: '🌐',
        script: '⚡',
        delay: '⏱️',
        conditional: '🔀',
      };

      nodes.push({
        id,
        position: {
          x: startX + i * (NODE_WIDTH + V_GAP),
          y: l * (NODE_HEIGHT + H_GAP),
        },
        data: {
          label: (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4, color: '#f0f0f5' }}>
                {typeIcons[step.type] ?? '📦'} {step.name}
              </div>
              <div style={{ fontSize: 10, color: '#6b6b80', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {step.type}
              </div>
            </div>
          ),
        },
        style: {
          background: '#1e1e2a',
          border: `2px solid ${statusColors[status] ?? '#2a2a3a'}`,
          borderRadius: 10,
          padding: '12px 16px',
          minWidth: NODE_WIDTH,
          boxShadow: status === 'running' ? `0 0 15px ${statusColors[status]}40` : 'none',
        },
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
      });
    }
  }

  // Build edges
  const edges: Edge[] = [];
  for (const step of steps) {
    for (const dep of step.dependsOn) {
      edges.push({
        id: `${dep}->${step.id}`,
        source: dep,
        target: step.id,
        type: 'smoothstep',
        animated: stepStatuses?.[dep] === 'running',
      });
    }
  }

  return { nodes, edges };
}
