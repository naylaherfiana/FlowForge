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
- [x] CRUD for workflows with versioning + rollback endpoint
- [x] Triggering: manual, cron-scheduled, webhook
- [x] Pagination, filtering, rate limiting on list endpoints
- [x] Tenant isolation (every query scoped by tenant_id — write a test that proves cross-tenant access is impossible)
- [x] JWT auth + RBAC (Admin/Editor/Viewer) guards
- [x] Input validation/sanitization on every endpoint (class-validator or zod)
- [x] Integration tests for the API
- [ ] (Bonus, only if time remains) GraphQL endpoint

### Phase 4 — Realtime Dashboard (Section C)
- [x] WebSocket/SSE channel pushing step-level status updates
- [x] DAG visual rendering (reactflow) for any workflow definition
- [x] Run history view: logs, duration, outcome per step
- [x] Global health panel: active runs, success/failure rate, avg execution time (24h)
- [x] Client-side caching + optimistic updates (TanStack Query)
- [ ] At least one E2E test covering a full workflow run, engine → API → dashboard

### Phase 5 — Infra & Deployment (Section E)
- [x] Multi-stage Dockerfile for backend
- [x] docker-compose.yml: API, Postgres, Redis, frontend (and broker if separate from Redis)
- [x] GitHub Actions CI: lint → test → build → artifact
- [x] Infra design doc/diagram for AWS/GCP production deploy (can be a simple diagram + short explanation, doesn't need to be built)

### Phase 6 — AI-Powered Enhancement (Section G)
- [x] Natural-language → DAG generator endpoint (see README's AI section for prompt/validation approach)
- [x] Document prompt engineering approach, token-limit handling, and malformed-output guarding in README

### Phase 7 — Code Quality Wrap-up (Section F)
- [x] `REVIEW.md`: review the provided flawed code snippet as if commenting on a teammate's PR — specific, constructive, references line-level issues
- [x] At least one feature branch + self-authored PR with a real description
- [x] Finalize README: setup instructions, architecture overview, trade-offs section filled in honestly
- [x] Re-read `brief.md` once more and check every bullet point is either done or consciously deferred (and noted as such)

### Phase 8 — Full Interactive Web App + WebSocket Fix + RBAC Verification
 
Goal: make FlowForge a fully usable web app (not just a read-only dashboard), and add a way to verify RBAC/tenant isolation for the demo video.
 
**8a. Frontend — Interactive features**
- [x] Login / Register page — form: email, password, tenant ID (or "create new tenant" option); on success, store JWT and redirect to dashboard
- [x] Create Workflow page — manual mode (form to define steps or paste JSON) AND AI mode (textarea to describe the workflow in plain English, "Generate DAG" button calling `POST /api/ai/generate-dag`, shows resulting DAG visually via `DagViewer`, "Save" button to persist); both modes call the existing workflow creation endpoint
- [x] "Run Workflow" button — on the workflow detail page, add a Run/Play button that triggers `POST /api/runs` (or the actual trigger endpoint); after triggering, navigate to or show the live run view
**8b. Fix WebSocket real-time updates** (currently broken per README's "Shortcuts Taken" section — `RunsService` does NOT call `emitStepUpdate()` from `EventsGateway` during execution; dashboard only works via TanStack Query polling)
- [x] Each step's status change (pending → running → success/failed) emits a WebSocket event scoped to the correct tenantId/runId
- [x] Frontend's `DagViewer`/`RunDetail` subscribes to these events and updates step colors live, without waiting for the next poll
- [x] Add JWT verification on WebSocket connection (currently trusts a `tenantId` query param — see README's "What I'd Harden for Production")
**8c. RBAC / Tenant Isolation verification for demo**
- [x] Add a small admin-only page (or a documented SQL script in a new file `docs/verify-rbac.sql`) that lists all users with their tenantId and role (email, role, tenant name)
- [x] Include a query/test that proves cross-tenant access fails (e.g. user from Tenant A querying Tenant B's workflow returns 404/403)
- [x] Add 1-2 seed users with different roles (admin, editor, viewer) across at least 2 different tenants via the seed script, so this is demoable without manual setup
**Constraints for this phase**
- Reuse existing API endpoints where possible — do not duplicate business logic in the frontend
- Keep commits atomic per feature (login page, create-workflow page, run button, websocket fix, rbac verification — separate commits)
- Update this checklist and README (architecture + "Shortcuts Taken" section, since some shortcuts are now fixed) in the same set of commits
- Run the full test suite after changes and report pass/fail count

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
