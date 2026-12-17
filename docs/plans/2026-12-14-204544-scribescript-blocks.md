---
schema: "codex-work-plan/v1"
created_at: "2026-12-14T20:45:44+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "4e46e795a611c4540d61a57e0c164f413042a930"
supersedes: []
superseded_by: []
related: ["docs/scribescript-parser.md"]
---

# scribescript-blocks

## Purpose

Give authors a lossless Blocks view for inspecting and editing nested ScribeScript in storylet Main Text.

## Approach and alternatives

Keep the source string canonical. Build an editor-only span projection and apply surgical edits. Use the actual runtime for an opt-in preview. Re-serializing an AST risks changing authored spacing, comments and expansion behavior.

- No alternative selected yet; record any material tradeoff before implementation.

## Scope and documentation

Prototype lookup and conditional blocks, source fragments, explicit preview inputs, and integration with the existing Scribe Assistant. Later phases cover gates and effects.

## Verification

- Exercise source round-trip, isolated field edits, unsupported fragments, live engine rendering and a real professional testimony. Run focused tests, parity, typecheck, lint and offline build. Any source change on view switch falsifies the design.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-14T20:45:44+01:00 — Plan created before implementation.
