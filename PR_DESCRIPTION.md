# Pull Request: AI-Powered DAG Generator

**Branch:** `feature/ai-dag-generator` → `master`

## Summary

Adds a natural-language-to-DAG workflow generator (`POST /api/ai/generate-dag`) that converts plain English descriptions into valid, executable workflow definitions.

## What Changed

### New Files
- `apps/api/src/modules/ai/ai.service.ts` — Core generation logic with dual strategy:
  - **LLM mode** (when `OPENAI_API_KEY` is set): Sends the description to GPT-4o-mini with a pinned system prompt containing the exact JSON schema and few-shot examples. Validates output through the same `validateWorkflow()` parser used for manual creation. Retries once with error feedback on validation failure.
  - **Fallback mode** (no API key): Rule-based keyword extraction that maps verbs to step types (`fetch` → HTTP GET, `notify` → HTTP POST, `wait` → delay, etc.).
- `apps/api/src/modules/ai/ai.controller.ts` — Endpoint with JWT + RBAC guard (Editor+ only)
- `apps/api/src/modules/ai/ai.dto.ts` — Request validation (min 10 chars, max 20 steps)
- `apps/api/src/modules/ai/ai.module.ts` — Module wiring
- `apps/api/src/modules/ai/__tests__/ai.service.spec.ts` — 8 unit tests covering the fallback generator

### Modified Files
- `apps/api/src/app.module.ts` — Registers AiModule
- `apps/api/src/modules/ai/ai.service.ts` — Fixed conditional step generation in fallback (was referencing non-existent step IDs)

## Design Decisions

1. **Dual strategy** instead of LLM-only: The fallback ensures the feature works out-of-the-box without requiring an API key, making local development and testing simpler.

2. **Same validation path**: Generated DAGs pass through the identical `validateWorkflow()` function used by the manual `POST /api/workflows` endpoint. This ensures no invalid DAG ever gets executed regardless of the source.

3. **Retry with error feedback**: On LLM validation failure, the error message is appended to the prompt for a second attempt. This leverages the LLM's ability to self-correct based on specific feedback.

4. **Low temperature (0.3)**: Prioritizes deterministic, schema-compliant output over creative variation.

## Testing

```
Test Suites: 6 passed, 6 total
Tests:       61 passed, 61 total
```

The 8 new tests cover:
- Keyword extraction accuracy (fetch, notify, delay)
- Multi-step dependency chaining
- `maxSteps` parameter enforcement
- Parser validation pass-through
- Name derivation from description
- Edge case: vague descriptions still produce valid output

## How to Test Manually

```bash
# Without API key (uses fallback)
curl -X POST http://localhost:3000/api/ai/generate-dag \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"description": "Fetch user data, transform to CSV, upload to S3, notify team"}'
```

## Checklist

- [x] All 61 tests passing
- [x] Frontend builds successfully
- [x] No `any` without comment
- [x] Input validated at boundary (DTO)
- [x] Tenant-scoped (behind JWT auth)
- [x] README updated with AI documentation
