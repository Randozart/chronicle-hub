---
schema: "codex-work-plan/v1"
created_at: "2026-12-13T14:51:56+01:00"
timezone: "Europe/Amsterdam"
status: "active"
baseline_commit: "1548d46f10c82724c86431eef15b3e802c3b16bf"
supersedes: []
superseded_by: []
related: []
---

# scribescript-main-integration

## Purpose

Promote the ScribeScript parser on top of current main.

## Approach and alternatives

Port the parser modules and adapt their two overlapping integration points to main. Pin the oracle to the exact main revision. Keep the existing market implementation from main.

- No alternative selected yet; record any material tradeoff before implementation.

## Scope and documentation

Parser-only integration from 1548d46f, preserving scopes, account rewards and existing runtime contracts.

## Verification

- Run scope tests, parity against 41 local and public fixtures, Concrete Requiem campaign replay, typecheck, lint comparison, build and PR checks before merge. Logs in /tmp/ch-scribe-main.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-13T14:51:56+01:00 — Plan created before implementation.

- 2026-12-13T14:53:14+01:00 — Ported parser implementation and tests. The main-based integration keeps scoped reads, world writes, staged account awards, and Strudel interpolation. The legacy oracle is the exact GitHub main base. The market callback already matches main.
