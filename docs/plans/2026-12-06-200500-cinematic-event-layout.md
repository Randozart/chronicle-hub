---
schema: "codex-work-plan/v1"
created_at: "2026-12-06T20:05:00+01:00"
timezone: "Europe/Amsterdam"
status: "completed"
baseline_commit: "1e33e313"
supersedes: []
superseded_by: []
related: []
---

# cinematic-event-layout

## Purpose

Fix the cinematic storylet layout so actions are visible while reading, instead of adding a jump button. A live measurement at 1915x989 showed the options starting around y=1177 while the content viewport was 613px tall; the option list was below the fold in the same scroll pane as the prose.

## Approach and alternatives

On wide screens, make the active storylet a two-column layout: prose/scene art on the left and a sticky actions rail on the right. On narrower screens, stack normally and keep page scrolling. Reduce the cinematic banner height while an event is active so the reading column gets more vertical room. Alternative: keep the jump control; rejected because it hides the layout problem.

## Scope and documentation

`CinematicLayout.tsx`, `GameHub.tsx`, `styles/components/storylet.css`, and this plan. No content changes.

## Verification

Typecheck, production build, and live browser measurements at 1915x989, 1280x720 and 390x844 confirming actions are visible on wide screens and reachable on narrow screens.

## Results and evidence

Removed the rejected actions-jump control and changed the actual layout. On screens at least
1200px wide, an active storylet is now a two-column grid: prose and scene art on the left, a
sticky actions rail on the right. The rail has its own bounded scroll so long option lists remain
reachable without pushing the prose off-screen. Below 1200px the storylet stacks normally. While
an event is active the cinematic banner shrinks to `min(24vh, 240px)` and to 140px on mobile.

TypeScript check passes. Turbopack build in the deployment worktree failed on `next/font/google`
because Next inferred the home directory as workspace root; `next build --webpack` completed
successfully. Commit `e39238f8` was pushed to `chronicle-hub/main` and deployed through Coolify
deployment `wf16nouecttzqtfztrgm1wmu`; container
`wksoggcw4wggsooocoo44wwk-20261206T195352` now runs image
`wksoggcw4wggsooocoo44wwk:e39238f867981c3e7e06e2586ffda38082a43fe8`.

Live measurement at 1915x989 now places the options rail at y=432 with all four confrontation
options at least partly on screen (previously the list began at y=1177 below a 613px viewport).
At 1280x720 the rail is internally scrollable and the first three options are visible. At
390x844 the storylet stacks normally and the page scroll height is 2601px, so the options remain
reachable by page scroll.

## Change history

- 2026-12-06T20:05:00+01:00 — Plan created after rejecting the actions-jump workaround.
- 2026-12-06T20:18:00+01:00 — Implemented the two-column event layout and compact banner; typecheck
  and webpack production build pass.
