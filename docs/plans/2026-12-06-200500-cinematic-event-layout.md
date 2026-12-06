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
successfully. Live measurement is pending deployment.

## Change history

- 2026-12-06T20:05:00+01:00 — Plan created after rejecting the actions-jump workaround.
- 2026-12-06T20:18:00+01:00 — Implemented the two-column event layout and compact banner; typecheck
  and webpack production build pass.
