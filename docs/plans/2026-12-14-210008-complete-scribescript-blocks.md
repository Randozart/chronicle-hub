---
schema: "codex-work-plan/v1"
created_at: "2026-12-14T21:00:08+01:00"
timezone: "Europe/Amsterdam"
status: "implemented"
baseline_commit: "852ae29461471a785762d0efbd9bec9b7311ab34"
supersedes: []
superseded_by: []
related: ["docs/plans/2026-12-14-204544-scribescript-blocks.md"]
---

# complete-scribescript-blocks

## Purpose

Complete the Blocks author workflow for text, gates, and effects.

## Approach and alternatives

Reuse runtime Boolean and effects parsing. Patch source ranges and run previews on local state copies. Keep raw source available at every unsupported fragment. Use keyboard-accessible move actions for ordering.

- Use optional runtime observers to report actual short-circuiting and generated effects. Evaluating each block separately would lose aliases, execution order, and skipped branches.

## Scope and documentation

Creator Studio storylet and option fields. Add nested condition authoring, ordered effect authoring, source-preserving fallback and disposable previews. Capture screenshots of each mode.

## Verification

- Exercise source round-trip, authoring controls, short-circuit traces, and effects that depend on earlier writes. Run parser parity, typecheck, lint comparison, full build and a local visual smoke test. Any unrequested source change or engine divergence blocks completion.

## Results and evidence

The Blocks view is available on narrative, gate, and choice effects fields. Ambiguous source is preserved and stays editable. The [authoring guide](../scribescript-blocks.md) describes the supported fields and preview inputs.

Final checks include `npm run test:scribescript`, `npm run verify:scribescript -- --self-test`, the local world-export parity corpus, Chromium editor and save-payload smoke checks, and the repository lint, typecheck, build, and verification checks. Local logs and screenshots are collected outside the worktree.

## Change history

- 2026-12-14T21:00:08+01:00 — Plan created before implementation.

- 2026-12-14 — Added visual condition and effect editing, shared disposable state, and expanded narrative block controls.
