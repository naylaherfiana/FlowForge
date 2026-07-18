# AI Prompts Documentation

This document outlines the prompt engineering strategy and the key prompts used to develop the FlowForge Workflow Engine. 

A core part of the methodology was establishing a definitive build plan in `AGENTS.md` first. By explicitly instructing the AI to adhere to this living document, the development process remained highly structured and systematic across all phases, effectively utilizing the AI as an autonomous engineering agent. Minor follow-ups and conversational queries have been consolidated or omitted for clarity.

### 1. Initial Project Setup & Systematic Execution
> "Review `AGENTS.md` and `brief.md` thoroughly. Execute the implementation plan sequentially from Phase 1 to Phase 7 without pausing for confirmation between phases. Ensure the checklist in `AGENTS.md` is updated and commit changes after completing each phase. For any ambiguities in the requirements, make a sensible architectural assumption, document the trade-off in `README.md`, and proceed with the execution."
*(Note: Established the foundational agentic workflow, forcing the AI to use `AGENTS.md` as its source of truth).*

### 2. Phase 8 Implementation (Interactive Web App & WebSockets)
> "I have updated `AGENTS.md` with the detailed requirements for Phase 8. Read the updated plan and implement the Phase 8 features. Additionally, audit the previous phases and mark their Definition of Done (DoD) if completed."
*(Note: The strategy was to document the exact requirements for Phase 8 in `AGENTS.md` first, then prompt the AI to execute the new phase based on the updated plan).*

### 3. UI/UX and Authentication Enhancements
> "Enhance the user interface to ensure a premium, modern aesthetic, adhering to high-quality design standards."

> "Refactor the authentication flow: users should no longer need to manually input their tenant ID during login. Since the user-to-tenant mapping exists in the database, derive the tenant context automatically upon authenticating with email and password."

### 4. AI Workflow Generation & LLM Provider Configuration
> "Implement a robust execution script to test workflow runs for general use cases. I notice the AI generation is currently using dummy data instead of an actual LLM API. Please integrate Google Gemini using the `gemini-2.5-flash` model, as I will be providing a Gemini API key instead of OpenAI."

### 5. Workflow Editing & Versioning (CRUD & Rollback)
> "The current implementation only supports workflow creation. Refactor the engine to fully support CRUD operations so active workflows can be updated."

> "Implement a version rollback mechanism to allow reverting to previous workflow states."

### 6. Bug Fixing: State Synchronization & Metadata Rollbacks
> "I've encountered a state synchronization issue during rollback operations. When reverting from version 9 to version 7, the underlying JSON definition correctly rolls back, but the frontend still renders the metadata (title/description) from the newer version. Investigate and resolve this synchronization discrepancy between the database state and the frontend representation."

### 7. Monorepo Refactoring & Enterprise Standards
> "Conduct a thorough cleanup to remove all deprecated and unused code blocks."

> "Refactor the project structure to align with industry-standard monorepo patterns. Centralize environment management by moving `.env` and `.env.example` to the workspace root rather than duplicating them inside individual apps. Ensure the `README.md` is updated to reflect this new architecture."

### 8. CI/CD Stabilization & Documentation Polish
> "[Attached GitHub Actions Node.js Setup Error Logs] Resolve this CI/CD pipeline failure."
*(Used to fix a build error caused by missing package-lock.json files in the subdirectories after migrating to an NPM Workspaces monorepo).*

> "Audit the entire `README.md` to guarantee a frictionless onboarding experience for new developers pulling the repository. Verify that the setup instructions, including database migrations and seeding, are perfectly sequenced and easy to follow."
