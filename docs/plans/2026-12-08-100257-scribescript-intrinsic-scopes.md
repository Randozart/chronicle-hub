---
schema: "codex-work-plan/v1"
created_at: "2026-12-08T10:02:57+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "514095076fc2a6998363d3cec385c93321d0fb15"
supersedes: []
superseded_by: []
related: ["docs/plans/2026-12-08-092953-account-ending-history.md"]
---

# scribescript-intrinsic-scopes

## Purpose

Add explicit engine scopes to ScribeScript and replace hardcoded Winterstrike reward writes without changing previously recorded totals.

## Approach and alternatives

Use $$scope.member for world, target, and account, with shared scoped lookup and explicit permissions. Preserve old $, #, social syntax, and bare $$ music strings. Declare allowed account counters in the world settings. Store earned increments in the same terminal character write and reuse the per-ending archive, including legacy Gloom and Gleam snapshots. Keep account histories isolated by account and world. Adapt Strudel templates to the common evaluator while preserving legacy templates that use JavaScript expressions.

- Keep the dot mandatory so the Strudel meaning of bare double-dollar names survives. An award is an additive entry on the terminal save because a separate account update would have a retry window and require cross-document coordination.

## Scope and documentation

Canonical scoped references support world, social target, and world-specific account reads. Game System settings opt counters into account storage. Only signed-in ending resolutions can stage nonnegative whole-number account increments. Legacy reads and effects remain usable. Account totals read the prior ledger and saved states on demand, so rollout needs no record rewrite. The upgraded engine can still process the earlier Winterstrike export; publish the scoped world content only after upgrading ChronicleHub.

## Verification

- Run regression tests of text, conditions, ordered effects, target/world aliases, Strudel templates, and all Winterstrike endings. Rehearse signed-in totals with pre-existing snapshots, concurrent requests, reloading and deletion using disposable Mongo. Run full typecheck, lint baseline and production build. Preserve source, logs and plans locally.

## Results and evidence

Evidence lives under Projects/.winterstrike-review-local/scribescript-scopes. Run the existing ScribeScript parser tests, new scope and music tests, production typecheck/build, baseline ESLint comparison, and the standalone Mongo rehearsal. Live deployment is separate.

## Change history

- 2026-12-08T10:02:57+01:00 — Plan created before implementation.
