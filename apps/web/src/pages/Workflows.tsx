import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { Link } from 'react-router-dom';
import { GitBranch, Calendar, Webhook } from 'lucide-react';

export default function WorkflowsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.getWorkflows(),
  });

  if (isLoading) {
    return <div className="loading-container"><div className="spinner" /></div>;
  }

  return (
    <div className="animate-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">Workflows</h1>
          <p className="page-subtitle">Manage your workflow definitions and versions</p>
        </div>
        <Link to="/workflows/create" className="btn btn-primary">
          Create Workflow
        </Link>
      </div>

      {data?.data?.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <GitBranch />
            <p>No workflows yet.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {data?.data?.map((wf) => (
            <Link to={`/workflows/${wf.id}`} key={wf.id} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ cursor: 'pointer' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <GitBranch size={18} style={{ color: 'var(--accent-light)' }} />
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{wf.name}</span>
                      <span className="badge pending" style={{ fontSize: 11 }}>v{wf.currentVersion}</span>
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      {wf.description ?? 'No description'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text-muted)', fontSize: 12 }}>
                    {wf.cronExpression && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Calendar size={14} /> Scheduled
                      </span>
                    )}
                    {wf.webhookSecret && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Webhook size={14} /> Webhook
                      </span>
                    )}
                    <span>{new Date(wf.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
