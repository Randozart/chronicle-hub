---
schema: "codex-work-plan/v1"
created_at: "2026-12-04T16:50:51+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "dd95d04f273636d4b385c8742f793c360bea6445"
supersedes: []
superseded_by: []
related: []
---

# character-menu-audio

## Purpose

Support separate world menu music and clear browser audio activation.

## Approach and alternatives

Add a world setting and use the shared player playlist and AudioProvider. Preserve the existing fallback and keep retries available when resume is blocked.

- No alternative selected yet; record any material tradeoff before implementation.

## Scope and documentation

Identify affected files, contracts and documentation before implementation.

## Verification

- Check type, lint, production build and browser activation where available.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-04T16:50:51+01:00 — Plan created before implementation.

Baseline dd95d04f in an isolated checkout. The editor uses a world setting for the character selection screen. Continue using ordinary playlist fallbacks when menu music is unset or points to a missing track. The shared provider observes AudioContext state and retries on a click or keypress. Stop pending playback when switching tracks or muting. Logs are outside the checkout under /tmp/cr-menu-music.
