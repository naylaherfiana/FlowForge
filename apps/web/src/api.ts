const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

// Credentials are managed via the login/register flows

let authToken = localStorage.getItem('ff_token') ?? '';
let tenantId = localStorage.getItem('ff_tenant') ?? '';

export function setAuth(token: string, tenant: string) {
  authToken = token;
  tenantId = tenant;
  if (token) localStorage.setItem('ff_token', token);
  else localStorage.removeItem('ff_token');
  
  if (tenant) localStorage.setItem('ff_tenant', tenant);
  else localStorage.removeItem('ff_tenant');
}

export function getTenantId() {
  return tenantId;
}

export function getUserEmail() {
  if (!authToken) return '';
  try {
    const base64Url = authToken.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      window.atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload).email || '';
  } catch (e) {
    return '';
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'x-tenant-id': tenantId,
      ...options.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `API error: ${res.status}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

// ─── Types ──────────────────────────────────────────────────────────────

export interface Workflow {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  currentVersion: number;
  isActive: boolean;
  cronExpression: string | null;
  webhookSecret: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowVersion {
  id: string;
  workflowId: string;
  version: number;
  definition: WorkflowDefinition;
  changeNote: string | null;
  createdAt: string;
}

export interface WorkflowDefinition {
  name: string;
  description?: string;
  steps: StepDefinition[];
  globalTimeoutMs?: number;
}

export interface StepDefinition {
  id: string;
  name: string;
  type: string;
  config: Record<string, unknown>;
  dependsOn: string[];
}

export interface Run {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: number;
  status: string;
  triggerType: string;
  triggeredBy: string | null;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  steps?: RunStep[];
}

export interface RunStep {
  id: string;
  runId: string;
  stepId: string;
  stepName: string;
  stepType: string;
  status: string;
  output: unknown;
  error: string | null;
  attempts: number;
  durationMs: number | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface RunLog {
  id: string;
  runId: string;
  stepId: string | null;
  level: string;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface HealthStats {
  activeRuns: number;
  totalRuns24h: number;
  successRuns24h: number;
  failedRuns24h: number;
  successRate24h: number;
  avgExecutionTimeMs24h: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

// ─── API Functions ──────────────────────────────────────────────────────

export const api = {
  // Tenants
  getTenants: () => apiFetch<any[]>('/tenants'),
  createTenant: (data: { name: string; slug: string }) => apiFetch<any>('/tenants', { method: 'POST', body: JSON.stringify(data) }),

  // Auth
  login: (data: any) => apiFetch<{ accessToken: string; tenantId: string }>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: any) => apiFetch<{ id: string; email: string }>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  
  // Workflows
  getWorkflows: (params?: { search?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return apiFetch<PaginatedResponse<Workflow>>(`/workflows${query ? `?${query}` : ''}`);
  },

  getWorkflow: (id: string) =>
    apiFetch<Workflow & { versions: WorkflowVersion[] }>(`/workflows/${id}`),

  getWorkflowVersion: (workflowId: string, version: number) =>
    apiFetch<WorkflowVersion>(`/workflows/${workflowId}/versions/${version}`),

  createWorkflow: (data: {
    name: string;
    description?: string;
    steps: StepDefinition[];
    globalTimeoutMs?: number;
  }) => apiFetch<Workflow>('/workflows', { method: 'POST', body: JSON.stringify(data) }),

  updateWorkflow: (id: string, data: { name?: string; description?: string; steps?: StepDefinition[]; globalTimeoutMs?: number; cronExpression?: string }) =>
    apiFetch<Workflow>(`/workflows/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  deleteWorkflow: (id: string) =>
    apiFetch<void>(`/workflows/${id}`, { method: 'DELETE' }),

  rollbackWorkflow: (id: string, version: number) =>
    apiFetch<Workflow>(`/workflows/${id}/rollback`, { method: 'POST', body: JSON.stringify({ version }) }),

  // Runs
  getRuns: (params?: { workflowId?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    const base = params?.workflowId
      ? `/workflows/${params.workflowId}/runs`
      : '/runs';
    return apiFetch<PaginatedResponse<Run>>(`${base}${query ? `?${query}` : ''}`);
  },

  getRun: (id: string) => apiFetch<Run>(`/runs/${id}`),

  getRunLogs: (id: string) => apiFetch<RunLog[]>(`/runs/${id}/logs`),

  triggerRun: (workflowId: string) =>
    apiFetch<Run>(`/workflows/${workflowId}/runs`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Health
  getHealthStats: () => apiFetch<HealthStats>('/health/stats'),

  // AI
  generateDag: async (prompt: string) => {
    const res = await apiFetch<{ definition: WorkflowDefinition }>('/ai/generate-dag', {
      method: 'POST',
      body: JSON.stringify({ description: prompt }),
    });
    return res.definition;
  },
};
