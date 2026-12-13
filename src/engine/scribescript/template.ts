interface BlockSpan {
    start: number;
    end: number;
}

const MAX_EXPANSIONS = 500;

/**
 * Expand the leftmost innermost block and resume at its opening offset.
 * Replacement text can contain braces or complete a surrounding block, so
 * scan that text before advancing. Earlier unmatched openings stay on the stack.
 */
export function expandTemplate(
    text: string,
    evaluate: (content: string, span: BlockSpan) => string,
): string {
    let output = text;
    const openings: number[] = [];
    let cursor = 0;
    let expansions = 0;

    while (cursor < output.length && expansions < MAX_EXPANSIONS) {
        const char = output[cursor++];
        if (char === '{') {
            openings.push(cursor - 1);
        } else if (char === '}' && openings.length) {
            const start = openings.pop()!;
            const replacement = evaluate(output.slice(start + 1, cursor - 1), { start, end: cursor });
            output = output.slice(0, start) + replacement + output.slice(cursor);
            cursor = start;
            expansions++;
        }
    }
    return output;
}

interface ConditionalArm {
    condition?: string;
    body: string;
}

/** Read one arm using the legacy first-colon and whitespace rules. */
function readArm(source: string): ConditionalArm {
    const arm = source.trim();
    const colon = arm.indexOf(':');
    return colon < 0
        ? { body: arm }
        : { condition: arm.slice(0, colon).trim(), body: arm.slice(colon + 1).trim() };
}

/** Yield top-level arms in source order so the evaluator can stop at the first match. */
export function* parseConditionalArms(source: string): Generator<ConditionalArm> {
    let depth = 0;
    let start = 0;
    for (let cursor = 0; cursor < source.length; cursor++) {
        const char = source[cursor];
        if (char === '{') depth++;
        else if (char === '}') depth--;
        else if (char === '|' && depth === 0) {
            yield readArm(source.slice(start, cursor));
            start = cursor + 1;
        }
    }
    if (start < source.length) yield readArm(source.slice(start));
}
