import { parseCondition, splitConditionSpans, type Condition } from './boolean';
import { scanEffectSpans } from './effects';
import { replaceBlockSpan } from './editorBlocks';

type Span = Pick<Condition, 'start' | 'end'>;
type Delimiter = '&&' | '||' | ',';

export type GateNode = Condition | (Span & { kind: 'implicit'; children: Condition[] });

/** Trim the editable token span while leaving surrounding trivia in source. */
export function trimSpan(source: string, span: Span): Span {
    const raw = source.slice(span.start, span.end);
    const start = span.start + raw.length - raw.trimStart().length;
    return { start, end: start + raw.trim().length };
}

/** Keep unfinished syntax in a single source field until its boundaries are stable. */
function hasBalancedDelimiters(source: string, escapedQuotes: boolean): boolean {
    const opening = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
    const stack: string[] = [];
    let quote = '';
    for (let cursor = 0; cursor < source.length; cursor++) {
        const char = source[cursor];
        if (quote) {
            if (escapedQuotes && char === '\\') cursor++;
            else if (char === quote) quote = '';
        } else if (char === "'" || char === '"') quote = char;
        else if (opening.has(char)) stack.push(opening.get(char)!);
        else if (')]}'.includes(char) && stack.pop() !== char) return false;
    }
    return !quote && !stack.length;
}

/** Project the same expression spans that the game evaluates, including legacy comma groups. */
export function projectGate(source: string): GateNode | null {
    if (!source.trim() || !hasBalancedDelimiters(source, true)) return null;
    const parts = splitConditionSpans(source);
    const build = (start: number, end: number) => {
        const node = parseCondition(source.slice(start, end));
        const rebase = (part: Condition, depth: number): Condition | null => {
            if (depth > 12 || part.kind === 'depth-limit' || part.start >= part.end) return null;
            const span = { start: part.start + start, end: part.end + start };
            if (!source.slice(span.start, span.end).trim()) return null;
            if (part.kind === 'and' || part.kind === 'or') {
                const children = part.children.map(child => rebase(child, depth + 1));
                if (!children.every(child => child !== null)) return null;
                return { ...part, ...span, children };
            }
            if (part.kind === 'not' || part.kind === 'group') {
                const child = rebase(part.child, depth + 1);
                return child && { ...part, ...span, child };
            }
            return { ...part, ...span };
        };
        return rebase(node, 0);
    };
    if (parts.length <= 1) return build(0, source.length);
    const children = parts.map(part => {
        const span = trimSpan(source, part);
        return hasBalancedDelimiters(source.slice(span.start, span.end), true) ? build(span.start, span.end) : null;
    });
    if (!children.every(child => child !== null)) return null;
    const tail = source.slice(children[children.length - 1].end);
    if (tail.trim()) return null;
    return { kind: 'implicit', start: 0, end: source.length, children };
}

/** Build visual effect rows only when raw and runtime statement boundaries coincide. */
export function projectEffects(source: string): Span[] | null {
    if (source.includes('{//') || !hasBalancedDelimiters(source, false)) return null;
    const spans = [...scanEffectSpans(source)].map(span => trimSpan(source, span));
    const separators = spans.slice(1).every((span, i) => source.slice(spans[i].end, span.start).trim() === ',');
    return separators && (!spans.length ? !source.trim()
        : !source.slice(0, spans[0].start).trim() && !source.slice(spans[spans.length - 1].end).trim()) ? spans : null;
}

/** Swap tokens and leave layout and the separator between them in place. */
export function swapAdjacent(source: string, first: Span, second: Span): string {
    return replaceBlockSpan(source, { start: first.start, end: second.end },
        source.slice(second.start, second.end) + source.slice(first.end, second.start) + source.slice(first.start, first.end));
}

/** Delete one token along with a neighboring separator. */
export function removeListItem(source: string, spans: Span[], index: number): string {
    const span = spans[index];
    const next = spans[index + 1];
    const previous = spans[index - 1];
    return replaceBlockSpan(source, {
        start: !next && previous ? previous.end : span.start,
        end: next ? next.start : span.end,
    }, '');
}

/** Append a sibling within the selected expression or command list. */
export function appendListItem(source: string, span: Span, delimiter: Delimiter, item: string): string {
    return replaceBlockSpan(source, { start: span.end, end: span.end }, (delimiter === ',' ? ', ' : ` ${delimiter} `) + item);
}
