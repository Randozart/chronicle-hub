---
schema: "codex-work-plan/v1"
created_at: "2026-12-08T09:29:53+01:00"
timezone: "Europe/Amsterdam"
status: "planned"
baseline_commit: "514095076fc2a6998363d3cec385c93321d0fb15"
supersedes: []
superseded_by: []
related: []
---

# account-ending-history

## Purpose

Preserve completed ChronicleHub endings and Winterstrike Gloom and Gleam across signed-in characters and character deletion.

## Approach and alternatives

Use the clean 51409507 release checkout. Store the Winterstrike award delta atomically with the terminal character save. Before deletion, archive an idempotent completion snapshot; use a conditional delete to protect a concurrently finishing character. Aggregate live, archived and memorial-only completions by account, world and character. Display in My Worlds. Existing Winterstrike runs use surviving reward values; exclude unrecorded rewards. This avoids a second write on finish and a MongoDB replica-set dependency. Keep optional memorials and character quality rules intact.

- A separate write on each finish could fail independently of the character save. An archive on deletion retains the record while allowing the normal finish to stay a single write. The account read checks current characters before archived finishes so a concurrent delete does not make an ending disappear.

## Scope and documentation

The resolve and deck-save paths protect the terminal record against stale writes. Both character-delete modes archive completed runs first. The signed-in Chronicles GET adds an ending summary, which the My Projects dashboard renders separately from optional memorials. The seven named Winterstrike endings display the titles verified in the local recovery research. Winterstrike alone contributes Gloom and Gleam, and new characters begin with their authored qualities. Legacy Winterstrike snapshots supply recorded values where available. Prior deletions with no surviving record cannot be reconstructed.

## Verification

- Exercise concurrent finish, reload, repeat characters, legacy live and memorial snapshots, single/bulk deletion, account isolation and dashboard display against disposable Mongo. Run npm typecheck, lint comparison to 51409507 and production build. Preserve logs outside the checkout.

## Results and evidence

Capture the production build, type check, lint comparison to the clean release, and local signed-in API/browser rehearsal outside the checkout in the Projects .winterstrike-review-local/account-ending-history directory. No production changes are part of this plan.

## Change history

- 2026-12-08T09:29:53+01:00 — Plan created before implementation.
