import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LayoutDashboard, GitBranch, Play, Activity } from 'lucide-react';
import DashboardPage from './pages/Dashboard';
import WorkflowsPage from './pages/Workflows';
import WorkflowDetailPage from './pages/WorkflowDetail';
import RunDetailPage from './pages/RunDetail';
import RunsPage from './pages/Runs';
import LoginPage from './pages/Login';
import RegisterPage from './pages/Register';
import CreateWorkflowPage from './pages/CreateWorkflow';
import { getTenantId, getUserEmail } from './api';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 10_000,
    },
  },
});

export default function App() {
  const isAuthenticated = !!localStorage.getItem('ff_token') && !!getTenantId();

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {!isAuthenticated ? (
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<LoginPage />} />
          </Routes>
        ) : (
          <div className="app-layout">
            <aside className="sidebar">
              <div className="sidebar-header">
                <div className="sidebar-logo">
                  <div className="sidebar-logo-icon">F</div>
                  <span className="sidebar-logo-text">FlowForge</span>
                </div>
              </div>
              <nav className="sidebar-nav">
                <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <LayoutDashboard /> Dashboard
                </NavLink>
                <NavLink to="/workflows" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <GitBranch /> Workflows
                </NavLink>
                <NavLink to="/runs" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <Play /> Runs
                </NavLink>
              </nav>
              <div style={{ padding: '16px 12px', borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                    <Activity size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
                    <span style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={getUserEmail()}>
                      {getUserEmail()}
                    </span>
                  </div>
                  <button 
                    onClick={() => { localStorage.removeItem('ff_token'); localStorage.removeItem('ff_tenant'); window.location.href = '/login'; }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: 12, cursor: 'pointer' }}
                  >
                    Logout
                  </button>
                </div>
              </div>
            </aside>
            <main className="main-content">
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/workflows" element={<WorkflowsPage />} />
                <Route path="/workflows/create" element={<CreateWorkflowPage />} />
                <Route path="/workflows/:id" element={<WorkflowDetailPage />} />
                <Route path="/runs" element={<RunsPage />} />
                <Route path="/runs/:id" element={<RunDetailPage />} />
                <Route path="*" element={<DashboardPage />} />
              </Routes>
            </main>
          </div>
        )}
      </BrowserRouter>
    </QueryClientProvider>
  );
}
