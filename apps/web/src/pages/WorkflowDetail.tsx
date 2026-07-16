import { useQuery } from '@tanstack/react-query';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import DagViewer from '../components/DagViewer';
import { ArrowLeft, Play } from 'lucide-react';
import { useState } from 'react';

export default function WorkflowDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [isTriggering, setIsTriggering] = useState(false);

  const { data: workflow, isLoading } = useQuery({
    queryKey: ['workflow', id],
    queryFn: () => api.getWorkflow(id!),
    enabled: !!id,
  });

  const { data: latestVersion } = useQuery({
    queryKey: ['workflow-version', id, workflow?.currentVersion],
    queryFn: () => api.getWorkflowVersion(id!, workflow!.currentVersion),
    enabled: !!id && !!workflow,
  });

  const { data: runs } = useQuery({
    queryKey: ['runs', { workflowId: id }],
    queryFn: () => api.getRuns({ workflowId: id }),
    enabled: !!id,
  });

  if (isLoading) {
    return <div className="loading-container"><div className="spinner" /></div>;
  }

  if (!workflow) {
    return <div className="empty-state"><p>Workflow not found</p></div>;
  }

  return (
    <div className="animate-in">
      <Link to="/workflows" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} /> Back to Workflows
      </Link>

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">{workflow.name}</h1>
          <p className="page-subtitle">
            Version {workflow.currentVersion} · Created {new Date(workflow.createdAt).toLocaleDateString()}
          </p>
        </div>
        <button 
          className="btn btn-success" 
          disabled={isTriggering}
          onClick={async () => {
            if (!id) return;
            setIsTriggering(true);
            try {
              const run = await api.triggerRun(id);
              navigate(`/runs/${run.id}`);
            } catch (err: any) {
              alert(err.message || 'Failed to trigger run');
              setIsTriggering(false);
            }
          }}
        >
          <Play size={16} /> {isTriggering ? 'Starting...' : 'Run Workflow'}
        </button>
      </div>

      {/* DAG Visualization */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2 className="card-title">Workflow DAG</h2>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {latestVersion?.definition.steps.length ?? 0} steps
          </span>
        </div>
        {latestVersion?.definition ? (
          <DagViewer definition={latestVersion.definition} />
        ) : (
          <div className="loading-container"><div className="spinner" /></div>
        )}
      </div>

      {/* Version History */}
      {workflow.versions && workflow.versions.length > 0 && (
        <div className="card" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <h2 className="card-title">Version History</h2>
          </div>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Note</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {workflow.versions
                  .sort((a, b) => b.version - a.version)
                  .map((v) => (
                    <tr key={v.id}>
                      <td>
                        <span className="badge accent" style={{ background: 'var(--accent-glow)', color: 'var(--accent-light)' }}>
                          v{v.version}
                        </span>
                        {v.version === workflow.currentVersion && (
                          <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--success)' }}>current</span>
                        )}
                      </td>
                      <td>{v.changeNote ?? '—'}</td>
                      <td>{new Date(v.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Run History */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Run History</h2>
        </div>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Run</th>
                <th>Status</th>
                <th>Trigger</th>
                <th>Version</th>
                <th>Duration</th>
                <th>Started</th>
              </tr>
            </thead>
            <tbody>
              {runs?.data?.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    No runs yet
                  </td>
                </tr>
              )}
              {runs?.data?.map((run) => (
                <tr key={run.id}>
                  <td><Link to={`/runs/${run.id}`}>{run.id.slice(0, 8)}…</Link></td>
                  <td><span className={`badge ${run.status}`}><span className="badge-dot" />{run.status}</span></td>
                  <td style={{ textTransform: 'capitalize' }}>{run.triggerType}</td>
                  <td>v{run.workflowVersion}</td>
                  <td>{run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : '—'}</td>
                  <td>{run.startedAt ? new Date(run.startedAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
