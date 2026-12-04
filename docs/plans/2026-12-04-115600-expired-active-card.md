---
schema: "codex-work-plan/v1"
created_at: "2026-12-04T11:56:00+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "f38c910770f8474b74868c98407417e2f5eb8fc9"
supersedes: []
superseded_by: []
related: []
---

# expired-active-card

## Purpose

Return players to the hub when an open drawn card expires.

## Approach and alternatives

Share expiry predicate and expire the active cursor only when it represents a drawn card. Recheck before action costs and before restoring the scene.

- World choice guards alone can leave a no_return event stranded.

## Scope and documentation

Production base f38c9107. Signed-in reload, guest restoration, client active view and resolve recovery. Preserve intentional out-of-hand redirects and keep_if_invalid.

## Verification

- Focused expiry, retention and redirect controls, typecheck, lint comparison, production build and Coolify rollout verification.

## Results and evidence

Record actual outcomes, affected contracts/docs, commits and evidence links as work completes.

## Change history

- 2026-12-04T11:56:00+01:00 — Plan created before implementation.

- 2026-12-04T12:02:05+01:00 — Scoped to held opportunities. Signed-in reload and guest restore recheck eligibility, resolve rejects before spending actions, and deck pruning clears the corresponding cursor. Out-of-hand redirects and keep_if_invalid retain their behavior. Verification evidence resides beside the isolated checkout.
