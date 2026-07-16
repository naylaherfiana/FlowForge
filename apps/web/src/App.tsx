import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LayoutDashboard, GitBranch, Play, Activity } from 'lucide-react';
import DashboardPage from './pages/Dashboard';
import WorkflowsPage from './pages/Workflows';
import WorkflowDetailPage from './pages/WorkflowDetail';
import RunDetailPage from './pages/RunDetail';
import RunsPage from './pages/Runs';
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
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px' }}>
                <Activity size={14} style={{ color: 'var(--success)' }} />
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>System Online</span>
              </div>
            </div>
          </aside>
          <main className="main-content">
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/workflows" element={<WorkflowsPage />} />
              <Route path="/workflows/:id" element={<WorkflowDetailPage />} />
              <Route path="/runs" element={<RunsPage />} />
              <Route path="/runs/:id" element={<RunDetailPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
