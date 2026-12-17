# ScribeScript Blocks in ChronicleHub

Creator Studio offers **Source** and **Blocks** on supported storylet and option fields. Both views edit the same saved string. Switching views preserves source byte for byte. Block edits replace the selected source span, and structural edits can also change the separators or parentheses needed for that operation. Source and the Scribe Assistant remain available.

## Editing

- **Text** lets you add paragraphs, quality lookups, conditional text, and raw ScribeScript from the toolbar. Select prose to edit it or format a selection with Markdown and ChronicleHub highlights. Add inline blocks at the prose caret or after the selected script block. Select a script block to edit it or remove it. Conditional branches can be added, edited, and reordered. For Concrete Requiem’s `{${$target_suspect}.index}`, previewing with `target_suspect` set to `s8` shows the inner lookup resolving before the outer lookup reads its index.
- **Conditions** show nested All, Any and Not blocks. Edit a comparison, add a check, change group logic or remove a check. Legacy top-level comma conditions appear as All. Preview shows which checks passed, failed or were skipped during short-circuit evaluation.
- **Effects** show commands in execution order. Edit common assignments and increments in fields, edit other commands as source, and move commands with the up and down buttons. Preview shows state changes, errors, and an expandable trace for each top-level command, including the work done by any commands it generates.

Incomplete or unfamiliar syntax remains editable as source. In the text editor, conditionals with nested expansions stay in Source fragments because those expansions can produce delimiters at runtime.

## Preview state

Each run uses a disposable game engine. Character qualities accept numbers, strings or objects such as `{"level":4,"index":8}`. Additional state can supply `world`, `target`, `targetName`, `account`, `equipment`, and `roll`. Effects can also preview terminal account awards with `"ending":true` and an initial account balance for each award ID. The roll defaults to 50. Random selections that make their own draws can still vary across runs.

Text preview renders Markdown and highlights through the same formatter used during play. A selected text fragment starts without aliases created by nearby fragments. Preview the full field when an expression depends on earlier text. Effect steps share one engine and therefore see earlier writes within the same preview. Preview state is local to the field and the current editing session.

Keyboard-accessible buttons support reordering. Drag-and-drop and importing a saved playtest state are follow-on ideas.
