import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useSocketEvent } from '../socket';
import { Activity, CheckCircle, XCircle, Clock, Zap, TrendingUp } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

export default function DashboardPage() {
  const queryClient = useQueryClient();

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['health-stats'],
    queryFn: api.getHealthStats,
    refetchInterval: 15_000,
  });

  const { data: recentRuns } = useQuery({
    queryKey: ['runs', { limit: 10 }],
    queryFn: () => api.getRuns({ limit: 10 }),
    refetchInterval: 10_000,
  });

  // Real-time updates
  useSocketEvent('run:update', () => {
    queryClient.invalidateQueries({ queryKey: ['health-stats'] });
    queryClient.invalidateQueries({ queryKey: ['runs'] });
  });

  return (
    <div className="animate-in">
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">Real-time overview of workflow execution health</p>
      </div>

      {/* Health Stats */}
      <div className="stats-grid">
        <div className="stat-card accent">
          <div className="stat-label"><Activity size={14} style={{ display: 'inline', marginRight: 6 }} />Active Runs</div>
          <div className="stat-value accent">{statsLoading ? '—' : stats?.activeRuns ?? 0}</div>
        </div>
        <div className="stat-card success">
          <div className="stat-label"><CheckCircle size={14} style={{ display: 'inline', marginRight: 6 }} />Success (24h)</div>
          <div className="stat-value success">{statsLoading ? '—' : stats?.successRuns24h ?? 0}</div>
        </div>
        <div className="stat-card error">
          <div className="stat-label"><XCircle size={14} style={{ display: 'inline', marginRight: 6 }} />Failed (24h)</div>
          <div className="stat-value error">{statsLoading ? '—' : stats?.failedRuns24h ?? 0}</div>
        </div>
        <div className="stat-card warning">
          <div className="stat-label"><TrendingUp size={14} style={{ display: 'inline', marginRight: 6 }} />Success Rate</div>
          <div className="stat-value warning">{statsLoading ? '—' : `${(stats?.successRate24h ?? 0).toFixed(1)}%`}</div>
        </div>
        <div className="stat-card accent">
          <div className="stat-label"><Clock size={14} style={{ display: 'inline', marginRight: 6 }} />Avg Duration</div>
          <div className="stat-value accent">
            {statsLoading ? '—' : stats?.avgExecutionTimeMs24h
              ? `${(stats.avgExecutionTimeMs24h / 1000).toFixed(1)}s`
              : '—'}
          </div>
        </div>
        <div className="stat-card success">
          <div className="stat-label"><Zap size={14} style={{ display: 'inline', marginRight: 6 }} />Total (24h)</div>
          <div className="stat-value success">{statsLoading ? '—' : stats?.totalRuns24h ?? 0}</div>
        </div>
      </div>

      {/* Recent Runs */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Recent Runs</h2>
          <Link to="/runs" className="btn btn-ghost btn-sm">View All</Link>
        </div>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Status</th>
                <th>Trigger</th>
                <th>Duration</th>
                <th>Started</th>
              </tr>
            </thead>
            <tbody>
              {recentRuns?.data?.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                    No runs yet. Trigger a workflow to see results here.
                  </td>
                </tr>
              )}
              {recentRuns?.data?.map((run) => (
                <tr key={run.id}>
                  <td><Link to={`/runs/${run.id}`}>{run.id.slice(0, 8)}…</Link></td>
                  <td><span className={`badge ${run.status}`}><span className="badge-dot" />{run.status}</span></td>
                  <td style={{ textTransform: 'capitalize' }}>{run.triggerType}</td>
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
