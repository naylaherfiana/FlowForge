# Code Review — Flawed Workflow Executor

**Author:** Nayla (reviewing as if this were a teammate's PR)

> **Context:** The following code snippet is a workflow step executor that was submitted as part of a pull request. I'm reviewing it as if it were a real teammate's code.

---

## The Code Under Review

```typescript
// workflow-runner.ts
import { Pool } from 'pg';

const db = new Pool(); // L4: global mutable state

export async function runWorkflow(workflowId: string, tenantId: any) { // L6
  const workflow = await db.query(
    `SELECT * FROM workflows WHERE id = '${workflowId}'`  // L8
  );

  if (!workflow.rows.length) {
    return null; // L11: silent failure
  }

  const steps = JSON.parse(workflow.rows[0].definition); // L14
  const results = {};

  for (let i = 0; i < steps.length; i++) { // L17
    const step = steps[i];
    try {
      const result = await executeStep(step); // L20
      results[step.id] = result;
      await db.query(
        `UPDATE run_steps SET status = 'completed', output = '${JSON.stringify(result)}'
         WHERE run_id = '${workflowId}' AND step_id = '${step.id}'`  // L24
      );
    } catch (e) {
      console.log('step failed', e); // L27
      results[step.id] = { error: e.message };
      // continue to next step
    }
  }
  return results;
}

async function executeStep(step: any): Promise<any> { // L34
  if (step.type === 'http') {
    const res = await fetch(step.config.url);
    return await res.json();
  } else if (step.type === 'script') {
    const { exec } = require('child_process'); // L39
    return new Promise((resolve) => {
      exec(step.config.command, (err, stdout) => { // L41
        resolve(stdout);
      });
    });
  } else if (step.type === 'delay') {
    await new Promise(r => setTimeout(r, step.config.ms));
    return { waited: step.config.ms };
  }
  // L48: no default case
}
```

---

## Review Comments

### 🔴 Critical — SQL Injection (L8, L24)

```typescript
`SELECT * FROM workflows WHERE id = '${workflowId}'`
```

**Problem:** String interpolation in SQL queries is a textbook SQL injection vulnerability. An attacker could pass `'; DROP TABLE workflows; --` as the `workflowId`.

**Fix:** Use parameterized queries:
```typescript
const workflow = await db.query(
  'SELECT * FROM workflows WHERE id = $1 AND tenant_id = $2',
  [workflowId, tenantId]
);
```

Also applies to L24 — the `UPDATE` statement interpolates both `result` and `step.id` directly.

---

### 🔴 Critical — Command Injection (L41)

```typescript
exec(step.config.command, (err, stdout) => { ... });
```

**Problem:** `exec()` passes the command through a shell, meaning a user-supplied `command` field like `ls; rm -rf /` would execute arbitrary code. This is a remote code execution (RCE) vulnerability.

**Fix:** Use `execFile()` instead of `exec()`, and validate/sanitize the command against an allowlist of permitted scripts:
```typescript
import { execFile } from 'child_process';
const ALLOWED_SCRIPTS = ['/opt/scripts/transform.sh', '/opt/scripts/report.sh'];
if (!ALLOWED_SCRIPTS.includes(step.config.command)) {
  throw new Error(`Script not in allowlist: ${step.config.command}`);
}
```

---

### 🔴 Critical — No Tenant Isolation (L8)

```typescript
`SELECT * FROM workflows WHERE id = '${workflowId}'`
```

**Problem:** The query doesn't filter by `tenantId` at all. Any user can access any tenant's workflows by guessing or enumerating IDs. The `tenantId` parameter is accepted but never used.

**Fix:** Always include `tenant_id` in the WHERE clause. This should be an architectural invariant enforced by a base repository class or middleware.

---

### 🔴 Critical — `tenantId: any` type (L6)

```typescript
export async function runWorkflow(workflowId: string, tenantId: any) {
```

**Problem:** Using `any` defeats TypeScript's type safety. The `tenantId` could be `undefined`, a number, an object, etc. — and since it's never used in the query anyway (see above), this masks a real bug.

**Fix:** `tenantId: string` — and use it in every query.

---

### 🟡 Major — No Retry Logic, No Backoff (L20)

```typescript
const result = await executeStep(step);
```

**Problem:** A single failure kills the step permanently. There's no retry with backoff, no configurable retry policy, no distinction between transient errors (network timeout) and permanent errors (404).

**Fix:** Wrap in a retry loop with exponential backoff:
```typescript
const result = await retryWithBackoff(
  () => executeStep(step),
  step.retryPolicy ?? { maxRetries: 3, initialDelayMs: 1000 }
);
```

---

### 🟡 Major — Sequential Execution Only (L17)

```typescript
for (let i = 0; i < steps.length; i++) {
```

**Problem:** Steps are always executed sequentially, even when the DAG allows parallel execution. This wastes time when independent steps could run concurrently.

**Fix:** Topologically sort the steps into levels and use `Promise.allSettled()` to execute each level in parallel:
```typescript
const levels = topologicalSort(steps);
for (const level of levels) {
  await Promise.allSettled(level.map(step => executeStep(step)));
}
```

---

### 🟡 Major — Silent Failure on Missing Workflow (L11)

```typescript
if (!workflow.rows.length) {
  return null;
}
```

**Problem:** Returning `null` forces every caller to check for null. The caller has no idea *why* it's null — was the workflow not found? Was there a DB error? Was the tenant wrong?

**Fix:** Throw a typed exception:
```typescript
if (!workflow.rows.length) {
  throw new WorkflowNotFoundError(workflowId);
}
```

---

### 🟡 Major — Error Swallowing (L27)

```typescript
catch (e) {
  console.log('step failed', e);
  results[step.id] = { error: e.message };
  // continue to next step
}
```

**Problem:** 
1. Failing steps are silently logged and skipped. Downstream steps that *depend* on the failed step will still run and likely produce garbage.
2. `console.log` is not a production-grade logging strategy — no level, no structured output, no persistence.
3. `e.message` assumes `e` is an `Error`, but `catch` receives `unknown` in strict mode.

**Fix:** Use a structured logger, check dependency satisfaction before running downstream steps, and type the error correctly:
```typescript
catch (error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  logger.error({ stepId: step.id, error: message }, 'Step failed');
  // Mark downstream steps as skipped
}
```

---

### 🟡 Major — Global Mutable DB Connection (L4)

```typescript
const db = new Pool();
```

**Problem:** A module-level `Pool` with no configuration is non-testable (can't mock it), uses hardcoded defaults, and creates a connection pool at import time — even if this module is never used.

**Fix:** Inject the database connection via dependency injection (constructor parameter or NestJS `@InjectRepository`).

---

### 🟢 Minor — `require()` Inside Function (L39)

```typescript
const { exec } = require('child_process');
```

**Problem:** Dynamic `require()` inside a function body is a CJS pattern that breaks tree-shaking and makes the dependency invisible to static analysis.

**Fix:** Use a top-level import:
```typescript
import { execFile } from 'child_process';
```

---

### 🟢 Minor — No Default Case in `executeStep` (L48)

**Problem:** If `step.type` is something other than `'http'`, `'script'`, or `'delay'`, the function silently returns `undefined`. This will cause confusing runtime errors.

**Fix:** Add an explicit default:
```typescript
default:
  throw new UnsupportedStepTypeError(step.type);
```

---

### 🟢 Minor — `SELECT *` Anti-pattern (L8)

**Problem:** `SELECT *` fetches all columns, including potentially large JSONB fields that aren't needed. It also breaks if columns are added/removed.

**Fix:** Select only the columns you need: `SELECT id, definition, tenant_id FROM workflows WHERE ...`

---

### 🟢 Minor — No Global Timeout

**Problem:** If a step hangs forever (e.g., an HTTP call to a dead endpoint), the entire workflow hangs forever. There's no timeout mechanism.

**Fix:** Wrap execution in an `AbortController` with a global timeout:
```typescript
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), workflow.globalTimeoutMs);
```

---

## Summary

| Severity | Count | Areas |
|----------|-------|-------|
| 🔴 Critical | 4 | SQL injection, command injection, tenant isolation, type safety |
| 🟡 Major | 4 | No retries, sequential-only, silent failures, global mutable state |
| 🟢 Minor | 4 | Dynamic require, no default case, SELECT *, no timeout |

**Overall:** This PR should **not be merged** in its current state. The four critical issues (SQL injection, command injection, missing tenant isolation, `any` types) are security vulnerabilities that must be fixed before any other changes. I'd suggest the author:

1. Fix all SQL to use parameterized queries
2. Add tenant scoping to every query
3. Replace `exec` with a sandboxed execution strategy
4. Enable TypeScript strict mode and eliminate `any`

Then address the major issues (retries, parallelism, error handling) in follow-up PRs.
