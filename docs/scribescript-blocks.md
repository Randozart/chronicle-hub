# ScribeScript Blocks in ChronicleHub

## Author workflow

Add Source and Blocks views to storylet Main Text. Source keeps the current editor and Scribe Assistant. Blocks shows prose with clickable inline expressions. An author can inspect a lookup, edit an individual conditional branch, or insert a lookup with the assistant.

For Concrete Requiem’s `{${$target_suspect}.index}`, the author can enter a preview state with `target_suspect` set to `s8` and the target's index set to 8. The engine trace shows the inner lookup returning `s8` before the outer lookup reads its index.

## Source and preview contracts

The saved field is the original ScribeScript string. Opening or closing Blocks leaves it byte-for-byte intact. A block edit splices only its source span. Unrecognized or incomplete syntax remains editable as a source fragment. The first prototype uses click-to-edit and keeps prose editing in Source.

Preview uses the actual text evaluator with an author-supplied throwaway state. It shows a selected fragment’s result and trace. A fragment preview starts without aliases from preceding fragments, so full-field preview is available for dependencies on surrounding text. The trace distinguishes expansion order from the conditional branch selected for visible output.

## Prototype acceptance

1. Open a professional testimony and locate a nested target reference.
2. Run the same fragment with two different preview states and see the resulting name or index.
3. Edit a conditional branch and verify the rest of the source stays byte-for-byte intact.
4. Insert a lookup with the assistant and inspect it in Blocks.
5. Keep unfamiliar syntax and incomplete input recoverable through a source fragment or the full Source view.

## Follow-on slices

Extend visual editing to visibility and unlock rules with nested All, Any, and Not groups. Use the actual condition evaluator to show passed, failed, and skipped checks. Add ordered effects and disposable before/after state previews after that. Evaluate drag-and-drop when there are branches or commands to reorder. Importing a copy of a playtest state can follow the initial manual preview inputs.
