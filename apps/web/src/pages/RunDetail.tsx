import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api';
import { useSocketEvent } from '../socket';
import { ArrowLeft, Clock, AlertTriangle } from 'lucide-react';
import DagViewer from '../components/DagViewer';
import { useState, useEffect } from 'react';

export default function RunDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const { data: run, isLoading } = useQuery({
    queryKey: ['run', id],
    queryFn: () => api.getRun(id!),
    enabled: !!id,
    refetchInterval: false, // disabled polling
  });

  const { data: wfVersion } = useQuery({
    queryKey: ['workflow-version', run?.workflowId, run?.workflowVersion],
    queryFn: () => api.getWorkflowVersion(run!.workflowId, run!.workflowVersion),
    enabled: !!run,
  });

  const { data: logs } = useQuery({
    queryKey: ['run-logs', id],
    queryFn: () => api.getRunLogs(id!),
    enabled: !!id,
    refetchInterval: false, // disabled polling
  });

  const [liveStatuses, setLiveStatuses] = useState<Record<string, string>>({});

  useEffect(() => {
    if (run?.steps) {
      const statuses: Record<string, string> = {};
      run.steps.forEach(s => { statuses[s.stepId] = s.status; });
      setLiveStatuses(statuses);
    }
  }, [run]);

  // Real-time step updates
  useSocketEvent('step:update', (data: any) => {
    if (data.runId === id) {
      setLiveStatuses(prev => ({ ...prev, [data.stepId]: data.status }));
      // Optionally invalidate silently to refresh table/logs without flickering
      queryClient.invalidateQueries({ queryKey: ['run', id] });
      queryClient.invalidateQueries({ queryKey: ['run-logs', id] });
    }
  });

  useSocketEvent('run:update', (data: { runId: string }) => {
    if (data.runId === id) {
      queryClient.invalidateQueries({ queryKey: ['run', id] });
    }
  });

  if (isLoading) {
    return <div className="loading-container"><div className="spinner" /></div>;
  }

  if (!run) {
    return <div className="empty-state"><p>Run not found</p></div>;
  }

  return (
    <div className="animate-in">
      <Link to="/runs" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} /> Back to Runs
      </Link>

      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 className="page-title">Run {run.id.slice(0, 8)}…</h1>
          <span className={`badge ${run.status}`}>
            <span className="badge-dot" />{run.status}
          </span>
        </div>
        <p className="page-subtitle">
          Workflow v{run.workflowVersion} · {run.triggerType} trigger
          {run.triggeredBy ? ` by ${run.triggeredBy}` : ''}
        </p>
      </div>

      {/* Run Metadata */}
      <div className="stats-grid" style={{ marginBottom: 24 }}>
        <div className="stat-card accent">
          <div className="stat-label"><Clock size={14} style={{ display: 'inline', marginRight: 6 }} />Duration</div>
          <div className="stat-value accent" style={{ fontSize: 24 }}>
            {run.durationMs ? `${(run.durationMs / 1000).toFixed(2)}s` : 'In progress…'}
          </div>
        </div>
        <div className="stat-card success">
          <div className="stat-label">Steps Completed</div>
          <div className="stat-value success" style={{ fontSize: 24 }}>
            {run.steps?.filter(s => s.status === 'success').length ?? 0}
            <span style={{ fontSize: 14, color: 'var(--text-muted)' }}> / {run.steps?.length ?? 0}</span>
          </div>
        </div>
        <div className="stat-card error">
          <div className="stat-label">Steps Failed</div>
          <div className="stat-value error" style={{ fontSize: 24 }}>
            {run.steps?.filter(s => s.status === 'failed').length ?? 0}
          </div>
        </div>
      </div>

      {run.error && (
        <div className="card" style={{ marginBottom: 24, borderColor: 'var(--error)', background: 'var(--error-dim)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <AlertTriangle size={20} style={{ color: 'var(--error)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 600, color: 'var(--error)', marginBottom: 4 }}>Error</div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{run.error}</div>
            </div>
          </div>
        </div>
      )}

      {/* DAG Visualization */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2 className="card-title">Live Execution</h2>
        </div>
        {wfVersion?.definition ? (
          <DagViewer definition={wfVersion.definition} stepStatuses={liveStatuses} />
        ) : (
          <div className="loading-container"><div className="spinner" /></div>
        )}
      </div>

      {/* Steps */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2 className="card-title">Steps</h2>
        </div>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>Type</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {run.steps?.map((step) => {
                const status = liveStatuses[step.stepId] ?? step.status;
                return (
                  <tr key={step.id}>
                    <td style={{ fontWeight: 500 }}>{step.stepName}</td>
                    <td><span className="badge pending" style={{ fontSize: 11 }}>{step.stepType}</span></td>
                    <td><span className={`badge ${status}`}><span className="badge-dot" />{status}</span></td>
                    <td>{step.attempts}</td>
                    <td>{step.durationMs ? `${step.durationMs}ms` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Logs */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Execution Logs</h2>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{logs?.length ?? 0} entries</span>
        </div>
        <div style={{ maxHeight: 400, overflowY: 'auto' }}>
          {logs?.length === 0 && (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No logs yet
            </div>
          )}
          {logs?.map((log) => (
            <div key={log.id} className="log-entry">
              <span className="log-time">{new Date(log.createdAt).toLocaleTimeString()}</span>
              <span className={`log-level ${log.level}`}>{log.level}</span>
              <span className="log-message">{log.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
