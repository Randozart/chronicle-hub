/**
 * Parenthesis- and quote-aware helpers for boolean condition parsing.
 *
 * Condition strings are a small DSL, not JavaScript, so `&&` and `||` must be
 * split only at the top level. Splitting on every occurrence makes
 * `A && (B || C)` behave like `(A && B) || C`, which silently hides authored
 * content. Braces and brackets are treated as grouping too because ScribeScript
 * interpolations may contain their own comparisons and operators.
 */

/** Advance through closing brackets and quoted spans while scanning. */
function scanGrouping(expression: string, visit: (index: number, char: string) => void): void {
    let depth = 0;
    let inQuote = false;
    let quoteChar = '';

    for (let i = 0; i < expression.length; i++) {
        const char = expression[i];

        if (inQuote) {
            if (char === '\\') {
                i++;
                continue;
            }
            if (char === quoteChar) inQuote = false;
            continue;
        }
        if (char === '"' || char === "'") {
            inQuote = true;
            quoteChar = char;
            continue;
        }
        if (char === '(' || char === '[' || char === '{') {
            depth++;
            continue;
        }
        if (char === ')' || char === ']' || char === '}') {
            depth = Math.max(0, depth - 1);
            continue;
        }
        if (depth === 0) visit(i, char);
    }
}

/**
 * Split an expression on a top-level boolean operator. Returns null when the
 * operator does not occur at depth zero, so callers can try the next
 * precedence level.
 */
export function splitTopLevelBoolean(expression: string, operator: '&&' | '||'): string[] | null {
    const parts: string[] = [];
    let start = 0;
    let found = false;

    scanGrouping(expression, (index) => {
        if (!expression.startsWith(operator, index)) return;
        parts.push(expression.slice(start, index));
        start = index + operator.length;
        found = true;
    });

    if (!found) return null;
    parts.push(expression.slice(start));
    return parts;
}

/**
 * Remove one pair of parentheses when, and only when, it wraps the whole
 * expression. `(A) && (B)` must keep both pairs; `(A && B)` may unwrap.
 */
export function unwrapOuterParentheses(expression: string): string | null {
    const trimmed = expression.trim();
    if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) return null;

    let depth = 0;
    let inQuote = false;
    let quoteChar = '';

    for (let i = 0; i < trimmed.length; i++) {
        const char = trimmed[i];

        if (inQuote) {
            if (char === '\\') {
                i++;
                continue;
            }
            if (char === quoteChar) inQuote = false;
            continue;
        }
        if (char === '"' || char === "'") {
            inQuote = true;
            quoteChar = char;
            continue;
        }
        if (char === '(' || char === '[' || char === '{') {
            depth++;
            continue;
        }
        if (char === ')' || char === ']' || char === '}') {
            depth--;
            if (depth === 0 && i < trimmed.length - 1) return null;
            if (depth < 0) return null;
        }
    }

    if (depth !== 0 || inQuote) return null;
    return trimmed.slice(1, -1);
}
