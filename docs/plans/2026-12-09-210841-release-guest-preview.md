---
schema: "codex-work-plan/v1"
created_at: "2026-12-09T21:08:41+01:00"
timezone: "Europe/Amsterdam"
status: "active"
baseline_commit: "9b5147b430b7ec817d0a3636f289820c51d5f824"
supersedes: []
superseded_by: []
related: []
---

# release-guest-preview

## Purpose

Release account-free, revocable world preview links for owner-only playtests, including Winterstrike.

## Approach and alternatives

Port the locally tested feature onto the live release baseline. Keep sharing opt-in by owner and keep Winterstrike unpublished. A separate preview deployment would not offer share links on ChronicleHub.

The owner issues a preview link at the point of sharing. Its seven-day expiry therefore starts when needed. Deploy only the application feature and leave link issuance to the owner.

## Scope and documentation

Port the tested proxy policy, token helper, owner management route and Settings control from the existing feature worktree. Keep world records, content, and grant state untouched. Test against the current private Winterstrike snapshot.

## Verification

- Compare lint against baseline, run the production build and guest preview integration against Winterstrike, then verify the exact live revision, signed-out privacy, and the management route.

## Results and evidence

Final local evidence and release checks are stored privately outside the repository in `.winterstrike-review-local/guest-preview-release` under Projects.

## Change history

- 2026-12-09T21:08:41+01:00 — Plan created before implementation.
