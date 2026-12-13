# ScribeScript parser architecture

ScribeScript has three engine entry points and a scalar expression parser. Templates, conditions, and ordered effects each interpret delimiters according to their own grammar.

| Entry point | Parsing and evaluation |
| --- | --- |
| Templates | A brace scanner retains block spans in the current text. It evaluates from the leftmost innermost block and resumes at each replacement. Conditional arms are read in source order. |
| Conditions | A Boolean tree records grouping, precedence, and source spans. The engine resolves comparison operands when evaluation reaches a leaf. |
| Effects | A statement scanner splits the authored list. Each statement expands against the current game state, then parses into a typed command for the interpreter. Generated statements run before the next sibling. |
| Scalar expressions | A lexer records token offsets and a Pratt parser builds an expression tree. A bounded interpreter supports scalar operators and an explicit set of Math functions and constants. |

Quality references, aliases, macros, and legacy comparison coercion remain runtime operations. Templates also accept ordinary prose. When the scalar parser cannot read an expanded value as an expression, it returns the value as text. Direct scalar parsing reports a syntax error with its offset in the supplied scalar source. The runtime keeps existing error and fallback behavior for authored prose.

## Expansion order

Read nested template expressions from the inside out. In `{${$target_suspect}.index}`, the inner lookup supplies a quality ID such as `s8`. The outer expression then reads `$s8.index`. Sibling blocks at the same nesting level resolve in source order. The engine also scans braces introduced by a returned value. Both forms are part of the current compatibility contract.

Boolean evaluation short-circuits independently of template expansion. If the left side of `||` is true or the left side of `&&` is false, the right side is skipped. The Boolean depth limit reports an offset when evaluation reaches a branch that exceeds it. Template blocks embedded in a surrounding string still follow inner-to-outer expansion.

Run `npm run test:scribescript` for focused tests. Run `npm run verify:scribescript -- --self-test` for the pinned-engine differential gate and its planted mismatch check. Pass additional world-export JSON files to the same command for offline corpus runs. The corpus samples three states per field. Campaign replays exercise authored paths with saved qualities and generated state. Private world exports stay outside the repository.
