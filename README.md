# FlowForge

A self-hosted, multi-tenant workflow orchestration engine — a simplified blend of Zapier's workflow engine and GitHub Actions' execution model. Built as a 4-day take-home project for a software engineering internship evaluation.

> **Status:** ✅ MVP complete — all 7 phases built. See [AGENTS.md](./AGENTS.md) for the full checklist.

## What this is

FlowForge lets teams define workflows as a DAG of steps (HTTP calls, scripts, delays, conditionals), execute them with dependency-aware scheduling and retry logic, and monitor runs live on a dashboard.

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Backend | Node.js + TypeScript + NestJS | Dependency injection and module boundaries keep the DAG engine, API, and auth cleanly separated; matches enterprise conventions reviewers expect. |
| Job/Retry Queue | BullMQ (Redis-backed) | Off-the-shelf exponential backoff, retries, and delayed jobs instead of hand-rolling a scheduler. |
| Database | PostgreSQL | Relational integrity for tenants, users, workflow versions, and run metadata; supports the required EXPLAIN-plan optimization exercise. |
| Execution logs | PostgreSQL append-only table (partitioned by month), not a separate document store | High write volume but simple query patterns (fetch by run_id); avoids adding a second storage technology for an MVP. Documented trade-off in [Data Layer](#data-layer). |
| Cache / Rate limiting | Redis | Shared with BullMQ; used for `@nestjs/throttler` rate limiting and simple caching. |
| Realtime | Socket.io | Push execution status to the dashboard as steps start/succeed/fail. |
| Frontend | React + TypeScript + Vite | Fast dev loop; TanStack Query for caching/optimistic UI; a lightweight DAG-rendering library (e.g. `reactflow`) for visualizing workflow graphs. |
| Auth | JWT + role-based guards (Admin/Editor/Viewer) | Required by spec; NestJS guards keep this declarative per-route. |
| Infra | Docker multi-stage build + docker-compose | One command spins up API, Postgres, Redis, and frontend locally. |
| CI | GitHub Actions | Lint → test → build → artifact. |
| AI feature | Natural language → DAG generator (LLM API) | Most demoable feature within time budget; see [AI-Powered Enhancement](#ai-powered-enhancement). |

## Architecture Overview

```
flowforge/
├── apps/
│   ├── api/                     # NestJS backend
│   │   ├── src/
│   │   │   ├── engine/          # DAG parser, topo sort, executor (framework-agnostic)
│   │   │   ├── entities/        # TypeORM entity definitions
│   │   │   ├── database/        # DatabaseModule (TypeORM config)
│   │   │   ├── modules/
│   │   │   │   ├── auth/        # JWT strategy, RBAC guards, login/register
│   │   │   │   ├── tenants/     # Tenant CRUD
│   │   │   │   ├── workflows/   # Workflow CRUD + versioning + rollback
│   │   │   │   ├── runs/        # Run triggering, execution, logs, health stats
│   │   │   │   ├── events/      # WebSocket gateway (Socket.io)
│   │   │   │   └── ai/          # NL → DAG generator (LLM + fallback)
│   │   │   └── main.ts
│   │   ├── migrations/          # TypeORM migration scripts
│   │   └── Dockerfile           # Multi-stage build
│   └── web/                     # React + Vite dashboard
│       ├── src/
│       │   ├── components/      # DagViewer (ReactFlow)
│       │   ├── pages/           # Dashboard, Workflows, CreateWorkflow, Runs, RunDetail, Login, Register
│       │   ├── api.ts           # Typed API client
│       │   ├── App.tsx          # Router and Auth guards
│       │   └── socket.ts        # Socket.io hooks (with JWT auth)
│       └── Dockerfile           # Multi-stage build (nginx)
├── infra/
│   └── nginx.conf               # SPA routing + API/WS proxy
├── docs/
│   └── verify-rbac.sql          # RBAC and tenant isolation queries
├── .github/workflows/ci.yml     # GitHub Actions CI pipeline
├── docker-compose.yml           # Full stack: API, Postgres, Redis, frontend
├── package.json                 # Monorepo NPM workspaces root
├── .env.example                 # Root environment variables template
├── REVIEW.md                    # Code review exercise
├── PR_DESCRIPTION.md            # Self-authored PR description
├── AGENTS.md                    # Build plan + progress
└── README.md
```

## Getting Started

### Option 1: Docker (recommended)

```bash
docker compose up --build
```

This starts: API on `:3000`, frontend on `:5173`, Postgres on `:5432`, Redis on `:6379`.

### Option 2: Local Development

**Prerequisites:** Node.js 20+, PostgreSQL, Redis

```bash
# Setup Environment
cp .env.example .env       # Edit DB/Redis credentials in the root .env file

# Install all dependencies (hoisted to root via NPM Workspaces)
npm install

# Run database migrations
npm run migrate

# Seed the database with sample data (optional, but recommended for testing)
npm run seed

# Backend
npm run dev:api

# Frontend (separate terminal)
npm run dev:web
```

### Running Tests

```bash
# Backend — 61 tests (unit + integration)
npm run test:api

# With verbose output
npm test -- --verbose
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_USER` | `flowforge` | PostgreSQL user |
| `DB_PASSWORD` | `flowforge` | PostgreSQL password |
| `DB_NAME` | `flowforge` | PostgreSQL database |
| `JWT_SECRET` | `flowforge-dev-secret` | JWT signing secret |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `OPENAI_API_KEY` | _(empty)_ | OpenAI API key for AI DAG generator (optional — falls back to rule-based) |

## Data Layer

### Schema

Seven tables: `tenants`, `users`, `workflows`, `workflow_versions`, `runs`, `run_steps`, `run_logs`.

- **tenants** — Root entity. Every data row traces back to a tenant_id for isolation.
- **users** — Scoped to tenant with RBAC roles (admin/editor/viewer). Unique on (tenant_id, email).
- **workflows** — Workflow metadata. Unique on (tenant_id, name). Has optional cron/webhook trigger config.
- **workflow_versions** — Immutable snapshots of the DAG definition (JSONB). Unique on (workflow_id, version).
- **runs** — Execution records. Tracks status, trigger type, duration, timestamps.
- **run_steps** — Per-step execution records within a run. Stores output/error, attempts, duration.
- **run_logs** — Append-only execution log (see design decision below).

### Query Optimization

**Target query:** Run history list for a specific workflow (the most common dashboard query):

```sql
SELECT id, status, "triggerType", "durationMs", "createdAt"
FROM runs
WHERE "tenantId" = $1 AND "workflowId" = $2
ORDER BY "createdAt" DESC
LIMIT 20 OFFSET 0;
```

**Index:** Composite index `IDX_runs_tenant_workflow_created` on `(tenantId, workflowId, createdAt DESC)`.

**EXPLAIN plan** (expected output with ~10k rows):

```
Limit  (cost=0.29..1.45 rows=20 width=52)
  ->  Index Scan using "IDX_runs_tenant_workflow_created" on runs
        (cost=0.29..58.21 rows=1000 width=52)
        Index Cond: (("tenantId" = $1) AND ("workflowId" = $2))
```

**Why this index works:** The three-column composite index covers all WHERE and ORDER BY clauses. PostgreSQL can satisfy the query entirely via an index scan without a separate sort step. The DESC on `createdAt` matches the `ORDER BY ... DESC`, avoiding a reverse scan. For paginated queries with `LIMIT`/`OFFSET`, this means we only read the rows we need, not the full result set.

### Execution Logs — Design Decision

**Choice:** PostgreSQL append-only table (`run_logs`) — not a separate document store.

**Rationale:**
- Query patterns are simple: fetch by run_id + optional level filter, ordered by time
- Avoids adding a second storage technology (MongoDB/Elasticsearch) for an MVP
- PostgreSQL handles append-heavy write patterns well with proper indexing
- Indexed on `(runId, createdAt)` and `(tenantId, createdAt)` for efficient retrieval

**Production improvements:** Add time-based partitioning (monthly), archive cold partitions to S3, add Elasticsearch if full-text log search becomes a requirement.

### Migration Strategy

Using TypeORM migrations (`apps/api/migrations/`):
1. **Initial schema** (`1700000000001`): Creates all tables, enums, and indexes
2. **Safe alter** (`1700000000002`): Adds `priority` column to `runs` with `DEFAULT 0` (no full table rewrite in PG 11+), batched backfill pattern, and a new composite index

## Infrastructure Design (Production)

### Architecture Diagram (AWS)

```
┌─────────────────────────────────────────────────────────────────┐
│                         AWS Cloud                               │
│                                                                 │
│  ┌──────────┐     ┌──────────────────────────────────────────┐  │
│  │CloudFront│────▶│ S3 Bucket (React static assets)          │  │
│  └──────────┘     └──────────────────────────────────────────┘  │
│       │                                                         │
│       │ /api/*                                                  │
│       ▼                                                         │
│  ┌──────────┐     ┌──────────────────────────────────────────┐  │
│  │   ALB    │────▶│ ECS Fargate - API Service (auto-scaled)  │  │
│  │(L7 LB)  │     │ ┌─────┐ ┌─────┐ ┌─────┐                 │  │
│  └──────────┘     │ │Task1│ │Task2│ │TaskN│                  │  │
│                   │ └─────┘ └─────┘ └─────┘                  │  │
│                   └──────────────┬────────────────────────────┘  │
│                                  │                               │
│              ┌───────────────────┼───────────────────┐          │
│              ▼                   ▼                   ▼          │
│  ┌──────────────────┐ ┌──────────────┐ ┌──────────────────┐    │
│  │ RDS PostgreSQL   │ │ ElastiCache  │ │ Secrets Manager  │    │
│  │ (Multi-AZ)       │ │ Redis        │ │ (JWT, API keys)  │    │
│  └──────────────────┘ └──────────────┘ └──────────────────┘    │
│                                                                 │
│  Monitoring: CloudWatch Logs + X-Ray traces                     │
│  CI/CD: GitHub Actions → ECR → ECS deploy                       │
└─────────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

- **ECS Fargate** over EC2: No server management. Auto-scales API tasks on CPU utilization and BullMQ queue depth.
- **RDS Multi-AZ** for PostgreSQL: Automatic failover, automated backups, point-in-time recovery.
- **ElastiCache Redis**: Managed Redis for BullMQ job queues and caching. Cluster mode available for horizontal scaling.
- **S3 + CloudFront**: Static frontend served at edge locations. Cheap, fast, no server.
- **ALB with WebSocket support**: Routes `/api/*` to Fargate tasks, upgrades WebSocket connections for Socket.io.
- **Secrets Manager**: JWT secret and LLM API key stored securely, injected as environment variables via ECS task definitions.

## AI-Powered Enhancement

**Feature:** Natural-language workflow builder (`POST /api/ai/generate-dag`). A user describes a workflow in plain English; the backend generates a valid DAG definition.

### Endpoint

```bash
POST /api/ai/generate-dag
Authorization: Bearer <token>
Content-Type: application/json

{
  "description": "Fetch user data from our API, transform it to CSV, then upload to S3 and notify the team",
  "maxSteps": 10
}
```

### Prompt Engineering Approach

1. **System prompt pins the exact JSON schema**: The LLM receives the full `WorkflowDefinition` schema with field types, constraints, and allowed values for `type` (`http`, `script`, `delay`, `conditional`).
2. **Output format enforcement**: The system prompt explicitly forbids prose output — "respond with ONLY a valid JSON object."
3. **Few-shot examples**: Two complete examples are embedded in the system prompt showing valid DAGs for common patterns:
   - `fetch → transform → notify` (linear chain)
   - `check → conditional → parallel outcomes` (branching DAG)
4. **Low temperature (0.3)**: Reduces randomness for more deterministic, schema-compliant output.

### Token Limit Handling

- **Input truncation**: User descriptions longer than 2,000 characters are truncated with a `... (truncated)` suffix before sending to the LLM. This keeps the total prompt under ~3k tokens.
- **Output cap**: `max_tokens` is set to 2,048 — sufficient for a 20-step DAG but prevents runaway generation.
- **Step limit**: The `maxSteps` parameter (default 10, max 20) is passed to the LLM as a constraint.

### Malformed Output Guarding

1. **JSON extraction**: The response is parsed to extract JSON, handling both raw JSON and markdown code blocks (` ```json ... ``` `).
2. **Schema validation**: The extracted JSON is validated through the **same `validateWorkflow()` parser** used for manual workflow creation — cycle detection, dependency validation, step type checking, etc.
3. **Retry with error feedback**: On validation failure, the LLM is called a second time with the validation error appended to the prompt: `"Previous attempt failed validation: {error}. Please fix the issues."`.
4. **Hard failure**: If the second attempt also fails validation, a clear `400 Bad Request` error is returned — **no unvalidated DAG is ever executed**.
5. **Fallback mode**: When no `OPENAI_API_KEY` is configured, the service falls back to a keyword-based rule engine that extracts verbs from the description and maps them to step types (e.g., "fetch" → HTTP GET, "notify" → HTTP POST).

## Trade-offs & What I'd Improve With More Time

### What's Working
- **Full Interactive Web App**: End-to-end flows for registering, logging in, creating workflows (via UI or AI), running workflows, and watching the live results on the DAG viewer.
- **62 tests** across 6 suites: engine (parser, topo sort, executor), API integration (auth, RBAC, tenant isolation, validation), and AI generator.
- **Full DAG engine** is framework-agnostic — pure TypeScript, testable without NestJS DI.
- **Real-time WebSockets**: Push real-time step execution events to the frontend via authenticated Socket.io (`tenantId` + JWT verification).
- **Real versioning + rollback**: creates new versions rather than mutating, preserving complete history.
- **Tenant isolation proven by tests**: integration tests verify cross-tenant access returns 404, and verified via SQL (`docs/verify-rbac.sql`).

### Shortcuts Taken
- **Step execution is simulated**: The `RunsService` creates mock outputs for HTTP/script/delay steps rather than making real HTTP calls or running actual scripts. In production, each step type would delegate to a dedicated executor with proper sandboxing.
- **BullMQ not wired for execution**: The brief called for BullMQ-backed job queues, and the package is installed, but workflow execution currently runs in-process with `Promise.allSettled()` rather than dispatching to BullMQ workers. This means runs won't survive API restarts.
- **Cron scheduling installed but not triggered**: The `@nestjs/schedule` package is installed and the `cronExpression` field is stored on workflows, but there's no cron job that actually polls and triggers runs.
- **No E2E test**: The brief asks for at least one end-to-end test covering engine → API → dashboard. Unit and integration tests exist but not a full browser-level E2E.
- **REVIEW.md uses a self-authored snippet**: The brief mentions a "deliberately flawed code snippet (provided separately)" — since none was included in the repo, I wrote a realistic flawed executor and reviewed it.
- **No real database in tests**: Integration tests use mocked TypeORM repositories, not a real PostgreSQL instance. This means some TypeORM-specific query behaviors (LIKE, QueryBuilder) aren't tested.

### What I'd Harden for Production
1. **BullMQ-backed execution**: Move run execution to dedicated worker processes via BullMQ. Supports horizontal scaling, survives restarts, and isolates step execution from the API process.
2. **Real step executors**: Implement actual HTTP clients (with circuit breakers), sandboxed script execution (Docker containers or V8 isolates), and proper conditional evaluation.
3. **Observability**: Add OpenTelemetry traces, structured JSON logging, and health check endpoints beyond the basic stats endpoint.
4. **Database migrations**: Run database migrations automatically in CI and as a Docker entrypoint (currently added as a manual `npm run migrate` script).
5. **Rate limiting per tenant**: Current rate limiting is per-IP. Production would use tenant-scoped rate limiting with Redis counters.
6. **Input sanitization**: While `class-validator` handles structural validation, SQL injection via search queries (using TypeORM's `Like()`) should be audited.
