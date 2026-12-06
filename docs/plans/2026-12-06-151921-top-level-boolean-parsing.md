---
schema: "codex-work-plan/v1"
created_at: "2026-12-06T15:19:21+01:00"
timezone: "Europe/Amsterdam"
status: "completed"
baseline_commit: "dd95d04f"
supersedes: []
superseded_by: []
related: []
---

# top-level-boolean-parsing

## Purpose

Fix `evaluateCondition` treating `A && (B || C)` as `(A && B) || C`, which hides authored storylets and card options.

## Approach and alternatives

Add a shared paren/quote-aware boolean splitter in `src/engine/scribescript/`, use it in both the engine condition evaluator and the text-processor condition evaluator, and unwrap parentheses only when one pair encloses the whole expression. Alternative: change every authored condition to arithmetic or duplicated OR groups; rejected because the parser contract should support normal boolean grouping.

## Scope and documentation

`src/engine/scribescript/boolean.ts` (new helper), `src/engine/scribescript/logic.ts`, `src/engine/textProcessor.ts`, focused `node:test` coverage, and this plan. No database or world-content changes.

## Verification

- Focused `npx tsx --test` for helper and evaluator semantics, including `A && (B || C)`, nested groups, negation and quoted operators.
- `npx tsc --noEmit` on touched files or the project typecheck command.
- `npm run lint` with no new diagnostics versus baseline.
- `npm run build` if the environment allows it.
- Confirm existing uncommitted engine work is preserved and only intended files are committed.

## Results and evidence

Added `src/engine/scribescript/boolean.ts` with `splitTopLevelBoolean` and
`unwrapOuterParentheses`, which respect parentheses, brackets, braces, quotes and escaped quotes.
Both `logic.ts` and `textProcessor.ts` now split `||` and `&&` only at the top level and unwrap
only a pair that encloses the whole expression. This makes `A && (B || C)` follow normal Boolean
precedence instead of `(A && B) || C`.

Focused tests: 9 helper/evaluator tests plus 3 text-processor tests pass. A real-world integration
script evaluated 12 Sodium Wisp conditions, including the four previously broken gates, and all
12 matched. `npm run typecheck` passes, `npm run build` succeeds, and focused ESLint reports no
new diagnostics in the added files; the touched evaluator files retain their pre-existing
`no-explicit-any`/`prefer-const` findings.

Not deployed. The live container still runs the previous engine build until a deployment is
authorized.

## Change history

- 2026-12-06T15:19:21+01:00 — Plan created before implementation.
- 2026-12-06T15:28:00+01:00 — Implemented the top-level Boolean splitter, wired both evaluators,
  added focused tests, and recorded typecheck/build/integration evidence.
