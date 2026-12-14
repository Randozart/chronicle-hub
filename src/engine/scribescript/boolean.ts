interface Span {
    start: number;
    end: number;
}

export type Condition = Span & (
    | { kind: 'leaf' | 'depth-limit' }
    | { kind: 'not' | 'group'; child: Condition }
    | { kind: 'and' | 'or'; children: Condition[] }
);

/** Scan Boolean separators while preserving legacy grouping and quoted text. */
function scanSeparators(source: string, start: number, end: number) {
    const and: number[] = [];
    const or: number[] = [];
    let quote = '';
    let depth = 0;
    let firstClose = -1;
    let underflow = false;

    for (let i = start; i < end; i++) {
        const char = source[i];
        if (quote) {
            if (char === '\\') i++;
            else if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (char === '(' || char === '[' || char === '{') {
            depth++;
        } else if (char === ')' || char === ']' || char === '}') {
            if (depth === 0) underflow = true;
            depth = Math.max(0, depth - 1);
            if (depth === 0 && firstClose < 0) firstClose = i;
        } else if (depth === 0 && i + 1 < end) {
            // The legacy scanner checks every offset, including overlapping operators.
            if (char === '|' && source[i + 1] === '|') or.push(i);
            if (char === '&' && source[i + 1] === '&') and.push(i);
        }
    }

    return {
        and,
        or,
        wrapped: source[start] === '(' && source[end - 1] === ')' &&
            firstClose === end - 1 && depth === 0 && !quote && !underflow,
    };
}

/** Split on top-level Boolean operators and leave comparison syntax opaque. */
export function parseCondition(source: string): Condition {
    const parse = (span: Span, depth: number): Condition => {
        if (depth > 256) return { ...span, kind: 'depth-limit' };
        const trimmed = source.slice(span.start, span.end);
        const start = span.start + trimmed.length - trimmed.trimStart().length;
        const end = start + trimmed.trim().length;
        const { or, and, wrapped } = scanSeparators(source, start, end);
        const separators = or.length ? or : and;

        if (separators.length) {
            const children: Condition[] = [];
            let cursor = start;
            for (const separator of separators) {
                children.push(parse({ start: cursor, end: Math.max(cursor, separator) }, depth + 1));
                cursor = separator + 2;
            }
            children.push(parse({ start: cursor, end }, depth + 1));
            return { ...span, kind: or.length ? 'or' : 'and', children };
        }
        if (wrapped) return { ...span, kind: 'group', child: parse({ start: start + 1, end: end - 1 }, depth + 1) };
        if (source[start] === '!' && start < end) {
            return { ...span, kind: 'not', child: parse({ start: start + 1, end }, depth + 1) };
        }
        return { ...span, kind: 'leaf' };
    };

    return parse({ start: 0, end: source.length }, 0);
}

export type ConditionObserver = (node: Condition, passed: boolean) => void;

/** Locate the legacy implicit-AND separators used by GameEngine. */
export function splitConditionSpans(source: string): Span[] {
    const parts: Span[] = [];
    let start = 0;
    let depth = 0;
    let quote = '';
    for (let i = 0; i < source.length; i++) {
        const char = source[i];
        if (quote) {
            if (char === quote) quote = '';
        } else if (char === '"' || char === "'") quote = char;
        else if (char === '{' || char === '[') depth++;
        else if (char === '}' || char === ']') depth = Math.max(0, depth - 1);
        else if (char === ',' && !depth) {
            parts.push({ start, end: i });
            start = i + 1;
        }
    }
    if (source.slice(start).trim()) parts.push({ start, end: source.length });
    return parts;
}

/** Evaluate reached branches, enforcing depth limits only where they are encountered. */
export function evaluateConditionTree(source: string, tree: Condition, leaf: (text: string) => boolean, observe?: ConditionObserver): boolean {
    const evaluate = (node: Condition): boolean => {
        const passed = visit(node);
        observe?.(node, passed);
        return passed;
    };
    const visit = (node: Condition): boolean => {
        switch (node.kind) {
            case 'depth-limit': throw new RangeError(`Boolean nesting exceeds 256 at offset ${node.start}`);
            case 'leaf': return leaf(source.slice(node.start, node.end));
            case 'group': return evaluate(node.child);
            case 'not': return !evaluate(node.child);
            case 'and': return node.children.every(evaluate);
            case 'or': return node.children.some(evaluate);
        }
    };
    return evaluate(tree);
}
