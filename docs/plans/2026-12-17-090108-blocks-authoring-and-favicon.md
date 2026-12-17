---
schema: "codex-work-plan/v1"
created_at: "2026-12-17T09:01:08+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "c13aadde568b31acc5c1b9d937f6698e1ccd02df"
supersedes: []
superseded_by: []
related: ["docs/plans/2026-12-14-210008-complete-scribescript-blocks.md"]
---

# blocks-authoring-and-favicon

## Purpose

Make Blocks usable for building narrative fields and serve the ChronicleHub favicon across sessions.

## Approach and alternatives

Add typed prose and insertion controls around the existing span projection. Apply formatting to the active prose selection and render preview through the player renderer. Replace the conflicting framework ICO with the existing platform brand.

- A rich-text document model would require round-tripping unsupported ScribeScript and Markdown. Keep the saved field as a single string.

## Scope and documentation

Creator Studio text Blocks, shared mode switch, site icon metadata and favicon asset.

## Verification

- Check byte-preserving toolbar edits and view changes, authenticated-surface editor interactions in a browser fixture, the signed-out favicon route, test suite, typecheck, lint delta and production build. Store logs in /tmp/ch-blocks-authoring.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-17T09:01:08+01:00 — Plan created before implementation.

- 2026-12-17T09:03:42+01:00 — Added text authoring controls, span-preserving Markdown formatting, player-rendered previews, a themed view switch and a branded fallback favicon.
