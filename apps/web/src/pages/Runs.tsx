import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';

export default function RunsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['runs'],
    queryFn: () => api.getRuns({ limit: 50 }),
    refetchInterval: 10_000,
  });

  if (isLoading) {
    return <div className="loading-container"><div className="spinner" /></div>;
  }

  return (
    <div className="animate-in">
      <div className="page-header">
        <h1 className="page-title">Runs</h1>
        <p className="page-subtitle">All workflow executions across your tenant</p>
      </div>

      <div className="card">
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Status</th>
                <th>Trigger</th>
                <th>Version</th>
                <th>Duration</th>
                <th>Started</th>
              </tr>
            </thead>
            <tbody>
              {data?.data?.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">
                      <Play />
                      <p>No runs yet</p>
                    </div>
                  </td>
                </tr>
              )}
              {data?.data?.map((run) => (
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
