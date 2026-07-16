# FlowForge

A self-hosted, multi-tenant workflow orchestration engine — a simplified blend of Zapier's workflow engine and GitHub Actions' execution model. Built as a 4-day take-home project for a software engineering internship evaluation.

> **Status:** 🚧 In progress — see [AGENTS.md](./AGENTS.md) for the build plan and current phase.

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
│   ├── api/                  # NestJS backend
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── auth/         # JWT, RBAC guards
│   │   │   │   ├── tenants/
│   │   │   │   ├── workflows/    # CRUD + versioning
│   │   │   │   ├── engine/       # DAG parser, topo sort, executor
│   │   │   │   ├── runs/         # run history, logs
│   │   │   │   ├── triggers/     # manual/cron/webhook
│   │   │   │   └── ai/           # NL → DAG generator
│   │   │   ├── common/           # interceptors, filters, pipes
│   │   │   └── main.ts
│   │   └── test/
│   └── web/                  # React dashboard
│       └── src/
├── infra/
│   ├── docker/
│   ├── migrations/
│   └── architecture-diagram.png
├── docker-compose.yml
├── REVIEW.md                 # code review exercise
├── AGENTS.md
└── README.md
```

_(Adjust this tree as the AI agent scaffolds the real project — keep it in sync.)_

## Getting Started

```bash
docker compose up --build
```

This starts: API on `:3000`, frontend on `:5173`, Postgres on `:5432`, Redis on `:6379`.

Run migrations:

```bash
docker compose exec api npm run migrate
```

Run tests:

```bash
docker compose exec api npm test
```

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

_(Fill in at the end — be honest: what got cut, what's a shortcut, what you'd harden for production.)_

## License

MIT
