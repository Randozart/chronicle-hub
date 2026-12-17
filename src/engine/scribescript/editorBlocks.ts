interface Span {
    start: number;
    end: number;
}

export type TextBlock = Span & { kind: 'prose' | 'lookup' | 'conditional' | 'source' };

interface Arm {
    condition?: Span;
    body: Span;
}

const lookupPattern = /^\$[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/;
const dynamicLookupPattern = /^\$\{\$[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*\}(?:\.[A-Za-z0-9_]+)*$/;

/** Recognize conditional arms whose delimiters remain stable under expansion. */
export function editableArms(source: string): Arm[] {
    if (/^\{\s*(?:\/\/|@[A-Za-z0-9_]+\s*=(?!=))/.test(source)) return [];
    const arms: Arm[] = [];
    let start = 1;
    let colon = -1;
    for (let cursor = 1; cursor < source.length; cursor++) {
        const char = source[cursor];
        // Nested code can produce delimiters at runtime. Keep those conditionals as source.
        if (char === '{' || (char === '}' && cursor !== source.length - 1)) return [];
        if (char === ':' && colon < 0) colon = cursor;
        if (char === '|' || cursor === source.length - 1) {
            if (colon < 0 && arms.length === 0) return [];
            if (colon < 0 && char === '|') return [];
            const condition = colon < 0 ? undefined : { start, end: colon };
            if (condition && !source.slice(start, colon).trim()) return [];
            arms.push({ condition, body: { start: colon < 0 ? start : colon + 1, end: cursor } });
            start = cursor + 1;
            colon = -1;
        }
    }
    return arms;
}

/** Project authored spans without evaluating or normalizing the source. */
export function projectTextBlocks(source: string): TextBlock[] {
    const blocks: TextBlock[] = [];
    let depth = 0;
    let start = 0;
    let prose = 0;
    for (let cursor = 0; cursor < source.length; cursor++) {
        if (source[cursor] === '{') {
            if (depth++ === 0) {
                start = cursor;
                if (prose < cursor) blocks.push({ kind: 'prose', start: prose, end: cursor });
            }
        } else if (source[cursor] === '}' && depth && --depth === 0) {
            const end = cursor + 1;
            const fragment = source.slice(start, end);
            const inner = fragment.slice(1, -1).trim();
            const kind = lookupPattern.test(inner) || dynamicLookupPattern.test(inner) ? 'lookup'
                : !inner.startsWith('//') && editableArms(fragment).length ? 'conditional' : 'source';
            blocks.push({ kind, start, end });
            prose = end;
        }
    }
    if (depth) blocks.push({ kind: 'source', start, end: source.length });
    else if (prose < source.length) blocks.push({ kind: 'prose', start: prose, end: source.length });
    return blocks;
}

/** Patch one span. Callers use the source snapshot that supplied the offsets. */
export function replaceBlockSpan(source: string, span: Span, value: string): string {
    return source.slice(0, span.start) + value + source.slice(span.end);
}

/** Return the authored quality and property path for recognized lookups. */
export function lookupParts(fragment: string) {
    const inner = fragment.slice(1, -1).trim();
    const dynamic = inner.startsWith('${');
    const end = dynamic ? inner.indexOf('}') : inner.indexOf('.');
    const quality = dynamic ? inner.slice(3, end) : inner.slice(1, end < 0 ? undefined : end);
    const property = dynamic ? inner.slice(end + 1) : end < 0 ? '' : inner.slice(end);
    return { quality, property, dynamic };
}
