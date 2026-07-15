# AGENTS.md

Guidance for AI coding agents (Claude Code, Cursor, Codex, Warp, etc.) working in this repository.

## What this repo is

A 4-day take-home project for a software engineering internship: **FlowForge**, a real-time multi-tenant workflow orchestration engine. Full requirements are in [`brief.md`](./brief.md) — read it before starting anything (it's the plain-text version of the original PDF assignment; read `brief.md`, not the PDF, to avoid burning tokens on PDF parsing). `README.md` is the human-facing summary of the stack and architecture; **keep it in sync** with whatever you actually build.

## Ground rules

- This is an **evaluation project**. Reviewers care as much about *how* it's built (commit history, trade-off reasoning, tests) as whether it runs. Do not skip Section F (Code Quality) to spend more time on features.
- Work in small, atomic commits with meaningful messages. Do not squash everything into one giant commit at the end.
- After finishing each phase below, update the "Progress" checklist in this file and the relevant section of `README.md` in the same commit.
- If a requirement is ambiguous, make a reasonable assumption, document it in `README.md` under Trade-offs, and move on — don't stall.

## Stack (already decided — don't re-litigate unless there's a real blocker)

Backend: NestJS (TypeScript) · Queue: BullMQ/Redis · DB: PostgreSQL · Realtime: Socket.io · Frontend: React + TypeScript + Vite + TanStack Query + reactflow · Infra: Docker + docker-compose · CI: GitHub Actions.

## Build order (priority, since 4 days is tight)

Work top to bottom. Each phase should be shippable/demoable before moving to the next — don't leave the engine half-working while polishing the dashboard.

### Phase 1 — Core Engine (Section A)
- [x] DAG data model + JSON schema for workflow definitions
- [x] Parser + validation (cycles, missing refs, invalid step types → clear errors)
- [x] Topological sort
- [x] Executor: parallel where the DAG allows, sequential where dependencies require it
- [x] Retry logic per step (exponential backoff, max retries via BullMQ)
- [x] Global workflow timeout
- [x] Unit tests for parser + executor (this is explicitly graded — don't skip)

### Phase 2 — Data Layer (Section D)
- [x] Schema: tenants, users, workflows, workflow_versions, runs, run_steps, run_logs
- [x] Migration tooling set up + one real migration script (safe schema alter, e.g. adding a column with backfill)
- [x] One indexed query with an EXPLAIN plan captured and explained in README
- [x] Decide & document: relational vs. document store vs. append-only log for logs (README already proposes append-only Postgres table — revisit only if there's a strong reason not to)

### Phase 3 — Multi-Tenant API (Section B)
- [ ] CRUD for workflows with versioning + rollback endpoint
- [ ] Triggering: manual, cron-scheduled, webhook
- [ ] Pagination, filtering, rate limiting on list endpoints
- [ ] Tenant isolation (every query scoped by tenant_id — write a test that proves cross-tenant access is impossible)
- [ ] JWT auth + RBAC (Admin/Editor/Viewer) guards
- [ ] Input validation/sanitization on every endpoint (class-validator or zod)
- [ ] Integration tests for the API
- [ ] (Bonus, only if time remains) GraphQL endpoint

### Phase 4 — Realtime Dashboard (Section C)
- [ ] WebSocket/SSE channel pushing step-level status updates
- [ ] DAG visual rendering (reactflow) for any workflow definition
- [ ] Run history view: logs, duration, outcome per step
- [ ] Global health panel: active runs, success/failure rate, avg execution time (24h)
- [ ] Client-side caching + optimistic updates (TanStack Query)
- [ ] At least one E2E test covering a full workflow run, engine → API → dashboard

### Phase 5 — Infra & Deployment (Section E)
- [ ] Multi-stage Dockerfile for backend
- [ ] docker-compose.yml: API, Postgres, Redis, frontend (and broker if separate from Redis)
- [ ] GitHub Actions CI: lint → test → build → artifact
- [ ] Infra design doc/diagram for AWS/GCP production deploy (can be a simple diagram + short explanation, doesn't need to be built)

### Phase 6 — AI-Powered Enhancement (Section G)
- [ ] Natural-language → DAG generator endpoint (see README's AI section for prompt/validation approach)
- [ ] Document prompt engineering approach, token-limit handling, and malformed-output guarding in README

### Phase 7 — Code Quality Wrap-up (Section F)
- [ ] `REVIEW.md`: review the provided flawed code snippet as if commenting on a teammate's PR — specific, constructive, references line-level issues
- [ ] At least one feature branch + self-authored PR with a real description
- [ ] Finalize README: setup instructions, architecture overview, trade-offs section filled in honestly
- [ ] Re-read `brief.md` once more and check every bullet point is either done or consciously deferred (and noted as such)

## Coding conventions

- TypeScript strict mode on. No `any` without a comment explaining why.
- Validate all external input at the boundary (controller/DTO level), not deep in business logic.
- Every module (engine, workflows, runs, auth) gets its own test folder colocated with the source.
- Prefer explicit error types over generic `Error` throws so the API layer can map them to correct HTTP status codes.
- Keep the DAG engine framework-agnostic (pure functions/classes) so it's unit-testable without spinning up Nest's DI container.

## Prompt logging

The submission requires an "AI prompt" deliverable — see `PROMPTS.md`. After each phase, remind the user (or, if asked, append directly) to record the actual prompt that was used for that phase in `PROMPTS.md`, including any correction/follow-up prompts. Do not fabricate prompts — only log what was actually sent.

## Definition of done (per phase)

A phase is done when: it has passing tests, the README/AGENTS checklist is updated, and it's committed on its own branch or with its own clearly scoped commit(s) — not when the code merely "runs once."
