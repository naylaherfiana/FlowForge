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

- **Schema:** `tenants`, `users`, `workflows`, `workflow_versions`, `runs`, `run_steps`, `run_logs` (partitioned).
- **Query optimization:** _(fill in after implementation — include the actual EXPLAIN plan and index chosen, e.g. a composite index on `(tenant_id, workflow_id, created_at)` for the run-history list endpoint.)_
- **Migration strategy:** numbered migration files (e.g. via `node-pg-migrate` or Prisma Migrate); one migration included that adds a column with a safe default and a backfill step, run outside a long transaction to avoid locking large tables.

## Infrastructure Design (Production)

_(Fill in once the MVP works — sketch: ALB → ECS/Fargate API tasks (auto-scaled on CPU/queue depth) → RDS Postgres (Multi-AZ) + ElastiCache Redis; static frontend on S3/CloudFront; Secrets Manager for JWT secret and LLM API key.)_

## AI-Powered Enhancement

**Feature:** Natural-language workflow builder. A user describes a workflow in plain English; the backend prompts an LLM to return a DAG definition as JSON matching the workflow schema.

- **Prompt engineering:** system prompt pins the exact JSON schema and forbids prose output; few-shot examples show valid DAGs for common patterns (fetch → transform → notify).
- **Token limits:** truncate/summarize very long user descriptions before sending; cap max output tokens to the largest valid DAG we expect to support.
- **Guarding against malformed output:** validate the LLM's JSON against the same Zod/class-validator schema used for the regular workflow-creation endpoint; on failure, retry once with the validation error appended to the prompt, then fall back to a clear error response — never execute an unvalidated DAG.

## Trade-offs & What I'd Improve With More Time

_(Fill in at the end — be honest: what got cut, what's a shortcut, what you'd harden for production.)_

## License

MIT
