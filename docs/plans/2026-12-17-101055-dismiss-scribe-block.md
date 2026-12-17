---
schema: "codex-work-plan/v1"
created_at: "2026-12-17T10:10:55+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "a330ef7cefa3f97ab3df389860de6d2f4fb3fc71"
supersedes: []
superseded_by: []
related: ["docs/plans/2026-12-17-090108-blocks-authoring-and-favicon.md"]
---

# dismiss-scribe-block

## Purpose

Let authors close an open text block without leaving Blocks mode.

## Approach and alternatives

Toggle a selected item and give its editor a Close block button. Dismissal changes only selection and returns focus to the selected block.

- Closing by clicking elsewhere would make dismissing the editor unpredictable during other edits.

## Scope and documentation

Creator Studio text Blocks. Source and insertion behavior remain part of the existing contract.

## Verification

- Chromium checks for toggling and dismissing both prose and script editors, keyboard focus, unchanged source, and insertion after dismissal. Run typecheck, lint comparison, tests and a local build.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-17T10:10:55+01:00 — Plan created before implementation.
