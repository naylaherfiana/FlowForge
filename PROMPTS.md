# AI Prompts Log

This file documents the prompts used with AI coding agents (Claude Code / IDE agent) while building FlowForge, submitted as part of the technical test deliverables.

## Setup

**Prompt used to kick off the project** (paste this to your IDE agent first):

```
Read AGENTS.md and brief.md in this repo before doing anything else.
Follow the phase order in AGENTS.md exactly. After finishing each checklist
item, mark it done in AGENTS.md and commit with a clear, atomic message.
Start with Phase 1 (Core Engine) now.
```

## Phase-by-phase prompts

Fill this in as you go — copy the actual prompt you typed for each phase, not a paraphrase. This is the point of the exercise: showing real prompting practice, including follow-ups/corrections.

### Phase 1 — Core Engine
```
[paste the prompt you gave, e.g.:]
Implement the DAG parser and topological sort described in brief.md Section A.
Include unit tests for cycle detection and invalid step-type rejection before
moving on.
```
_Follow-ups (if you had to correct or steer the agent):_
```
[e.g.: "The retry backoff isn't capped — add a max delay ceiling and a test for it."]
```

### Phase 2 — Data Layer
```
[paste prompt]
```

### Phase 3 — Multi-Tenant API
```
[paste prompt]
```

### Phase 4 — Realtime Dashboard
```
[paste prompt]
```

### Phase 5 — Infra & Deployment
```
[paste prompt]
```

### Phase 6 — AI-Powered Enhancement
```
[paste prompt]
```
This is also where the FlowForge **application itself** prompts an LLM (the natural-language → DAG feature). Document that system prompt here too, separately from your own IDE-agent prompts:

**System prompt used inside the app's `/ai/generate-workflow` endpoint:**
```
You convert a plain-English workflow description into a valid FlowForge DAG.
Respond with ONLY a JSON object matching this schema: <schema>.
Do not include prose, markdown, or explanation outside the JSON.
If the description is ambiguous, make the most reasonable assumption and
proceed — do not ask a question.

Examples:
<2-3 few-shot input/output pairs>
```

### Phase 7 — Code Quality Wrap-up
```
[paste prompt, e.g.:]
Write REVIEW.md reviewing the flawed snippet in <file> as if commenting on a
teammate's PR — specific, line-referenced, constructive.
```

## Notes on AI usage

- Which parts were mostly AI-generated vs. hand-written/heavily edited by you: _[fill in honestly]_
- Any output the AI agent got wrong that you had to fix yourself: _[fill in — this is a good signal of your review skill, not a weakness to hide]_
