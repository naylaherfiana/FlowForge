import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, setAuth } from '../api';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      let currentTenantId = '';
      const slug = tenantName.toLowerCase().replace(/\s+/g, '-');

      try {
        const tenants = await api.getTenants();
        const existingTenant = tenants.find((t: any) => t.slug === slug || t.name.toLowerCase() === tenantName.toLowerCase());
        if (existingTenant) {
          currentTenantId = existingTenant.id;
        }
      } catch (e) {
        // Fallback if list fails (e.g. auth/permissions before we set token), try direct create
      }

      if (!currentTenantId) {
        const tenantData = await api.createTenant({ name: tenantName, slug });
        currentTenantId = tenantData.id;
      }

      // Register the user
      setAuth('', currentTenantId);
      await api.register({ email, password, name, role });

      // Auto-login after registration
      const { accessToken } = await api.login({ email, password });
      setAuth(accessToken, currentTenantId);

      setTimeout(() => {
        navigate('/');
        window.location.reload();
      }, 100);
    } catch (err: any) {
      setError(err.message || 'Failed to register');
      setAuth('', '');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--bg-primary)', padding: '40px 0' }}>
      <div className="card" style={{ width: '100%', maxWidth: 400, padding: 32, borderRadius: 16, background: 'var(--bg-card)', border: 'none', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 32, justifyContent: 'center' }}>
          <div className="sidebar-logo-icon" style={{ width: 44, height: 44, fontSize: 22, borderRadius: 12, boxShadow: '0 0 20px rgba(108, 92, 231, 0.4)' }}>F</div>
          <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0, color: 'white' }}>Create an Account</h1>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {error && <div style={{ color: 'var(--error)', fontSize: 14, background: 'var(--error-dim)', padding: 12, borderRadius: 6 }}>{error}</div>}
          
          <div className="form-group">
            <label className="form-label">Tenant Name</label>
            <input 
              type="text" 
              className="input" 
              value={tenantName} 
              onChange={e => setTenantName(e.target.value)} 
              required
              placeholder="e.g. Acme Corp"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input 
              type="text" 
              className="input" 
              value={name} 
              onChange={e => setName(e.target.value)} 
              required
              placeholder="Jane Doe"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input 
              type="email" 
              className="input" 
              value={email} 
              onChange={e => setEmail(e.target.value)} 
              required
              placeholder="editor@acme.com"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input 
              type="password" 
              className="input" 
              value={password} 
              onChange={e => setPassword(e.target.value)} 
              required
              placeholder="••••••••"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Role</label>
            <select className="input" value={role} onChange={e => setRole(e.target.value)}>
              <option value="admin">Admin</option>
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>
          
          <button type="submit" className="btn btn-primary btn-block" disabled={isLoading} style={{ marginTop: 12, padding: '12px 16px', borderRadius: 10, fontSize: 15, background: '#8b5cf6', boxShadow: 'none' }}>
            {isLoading ? 'Registering...' : 'Register'}
          </button>

          <div style={{ textAlign: 'center', marginTop: 16, fontSize: 14 }}>
            <span style={{ color: '#6b6b80' }}>Already have an account? </span>
            <Link to="/login" style={{ color: 'white', textDecoration: 'none', fontWeight: 600 }}>Sign In</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
