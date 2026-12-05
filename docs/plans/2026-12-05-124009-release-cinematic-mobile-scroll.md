---
schema: "codex-work-plan/v1"
created_at: "2026-12-05T12:40:09+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "8f8dde78249d85032f58fbdf373a86165ef01020"
supersedes: []
superseded_by: []
related: []
---

# release-cinematic-mobile-scroll

## Purpose

Ship the locally tested mobile scroll fix to ChronicleHub and verify Sodium Wisp's opening choices are reachable.

## Approach and alternatives

Apply the cinematic scroll patch from local 3b755c5 to the current deployed main revision 8f8dde78. Keep unrelated worktree edits out of the release.

- No alternative selected yet; record any material tradeoff before implementation.

## Scope and documentation

ChronicleHub CinematicLayout and responsive CSS. Preserve the desktop pane and world content.

## Verification

- Compare lint against release baseline, typecheck, production build and actual touch input on the deployed opening.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-05T12:40:09+01:00 — Plan created before implementation.
