import { useQuery, useQueryClient } from '@tanstack/react-query';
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

  const latestVersion = workflow?.versions?.find(v => v.version === workflow.currentVersion);

  const { data: runs } = useQuery({
    queryKey: ['runs', { workflowId: id }],
    queryFn: () => api.getRuns({ workflowId: id }),
    enabled: !!id,
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editJson, setEditJson] = useState('');
  const [cronExp, setCronExp] = useState('');

  const queryClient = useQueryClient();

  const handleEditSave = async () => {
    try {
      const parsed = JSON.parse(editJson);
      await api.updateWorkflow(id!, {
        name: parsed.name,
        description: parsed.description,
        steps: parsed.steps,
        globalTimeoutMs: parsed.globalTimeoutMs,
        cronExpression: cronExp || undefined,
      });
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['workflow', id] });
    } catch (e: any) {
      alert('Failed to save: ' + (e.message || 'Invalid JSON'));
    }
  };

  const handleDelete = async () => {
    if (confirm('Are you sure you want to delete this workflow?')) {
      try {
        await api.deleteWorkflow(id!);
        navigate('/workflows');
      } catch (e: any) {
        alert('Failed to delete: ' + e.message);
      }
    }
  };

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

      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 className="page-title">{workflow.name}</h1>
          <p className="page-subtitle">
            Version {workflow.currentVersion} · Created {new Date(workflow.createdAt).toLocaleDateString()}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button 
            className="btn btn-ghost"
            onClick={() => {
              setEditJson(JSON.stringify(latestVersion?.definition || {}, null, 2));
              setCronExp(workflow.cronExpression || '');
              setIsEditing(!isEditing);
            }}
          >
            {isEditing ? 'Cancel Edit' : 'Edit JSON'}
          </button>
          <button className="btn btn-danger" onClick={handleDelete}>
            Delete
          </button>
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
      </div>

      {isEditing && (
        <div className="card" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <h2 className="card-title">Edit Workflow Definition</h2>
          </div>
          <div style={{ padding: 20 }}>
            <div style={{ marginBottom: 16 }}>
              <label className="form-label">Cron Expression (Optional)</label>
              <input 
                className="input" 
                value={cronExp} 
                onChange={e => setCronExp(e.target.value)} 
                placeholder="* * * * * (Every minute)"
              />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Use standard cron format. Leave empty to disable automatic scheduling.</span>
            </div>
            <div style={{ marginBottom: 16 }}>
              <label className="form-label">DAG JSON</label>
              <textarea 
                className="input" 
                style={{ height: 400, fontFamily: 'monospace' }} 
                value={editJson} 
                onChange={e => setEditJson(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" onClick={handleEditSave}>Save Changes (Creates new version)</button>
          </div>
        </div>
      )}

      {/* Trigger Setup Section */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2 className="card-title">Trigger Setup</h2>
        </div>
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Webhook Trigger</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
              Trigger this workflow from external systems by sending a POST request to this URL.
            </p>
            <pre style={{ background: 'var(--surface-sunken)', padding: 12, borderRadius: 6, fontSize: 13, overflowX: 'auto', border: '1px solid var(--border)' }}>
              curl -X POST http://localhost:3000/api/webhooks/{workflow.id}/trigger \<br/>
              &nbsp;&nbsp;-H "x-tenant-id: {workflow.tenantId}" \<br/>
              &nbsp;&nbsp;-H "x-webhook-secret: {workflow.webhookSecret}"
            </pre>
          </div>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Cron Schedule</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {workflow.cronExpression 
                ? `Active schedule: ${workflow.cronExpression}` 
                : 'No cron schedule configured. Edit workflow to set one.'}
            </p>
          </div>
        </div>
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
                  <th>Actions</th>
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
                      <td>
                        {v.version !== workflow.currentVersion && (
                          <button 
                            className="btn btn-ghost btn-sm"
                            onClick={async () => {
                              if (confirm(`Are you sure you want to rollback to version ${v.version}?`)) {
                                try {
                                  await api.rollbackWorkflow(id!, v.version);
                                  queryClient.invalidateQueries({ queryKey: ['workflow', id] });
                                } catch (e: any) {
                                  alert('Rollback failed: ' + e.message);
                                }
                              }
                            }}
                          >
                            Rollback
                          </button>
                        )}
                      </td>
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
