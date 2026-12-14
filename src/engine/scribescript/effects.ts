import { sanitizeScribeScript } from './utils';

/** Read effect statements in order, preserving the legacy quote and grouping rules. */
export function* parseEffectList(source: string): Generator<string> {
    const text = sanitizeScribeScript(source).replace(/\n/g, ' ');
    for (const { start, end } of scanEffectSpans(text)) yield text.slice(start, end).trim();
}

/** Find statement spans in normalized runtime input or comment-free editor source. */
export function* scanEffectSpans(text: string): Generator<{ start: number; end: number }> {
    let start = 0;
    let brackets = 0;
    let braces = 0;
    let quote = '';

    for (let cursor = 0; cursor < text.length; cursor++) {
        const char = text[cursor];
        if (quote) {
            if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (char === '[') brackets++;
        else if (char === ']') brackets = Math.max(0, brackets - 1);
        else if (char === '{') braces++;
        else if (char === '}') braces = Math.max(0, braces - 1);
        else if (char === ',' && brackets === 0 && braces === 0) {
            if (text.slice(start, cursor).trim()) yield { start, end: cursor };
            start = cursor + 1;
        }
    }
    if (text.slice(start).trim()) yield { start, end: text.length };
}

type Effect =
    | { kind: 'timer'; name: string; args: string }
    | { kind: 'batch'; category: string; filter: string | undefined; operator: string; value: string }
    | { kind: 'collection'; name: 'pick' | 'roll'; args: string; operator: string; value: string }
    | { kind: 'new'; id: string; args: string | undefined; value: string | undefined }
    | { kind: 'equip' | 'unequip'; args: string }
    | { kind: 'assign'; target: string; metadata: string | undefined; operator: string; value: string }
    | { kind: 'invalid-equip' }
    | { kind: 'ignored' };

const timers = new Set(['schedule', 'reset', 'update', 'cancel']);
const ignored = { kind: 'ignored' } as const;

/** Classify an expanded statement without evaluating values or mutating game state. */
export function parseEffectCommand(command: string): Effect {
    const timer = command.match(/^%([a-zA-Z_]+)\[(.*?)\]$/);
    if (timer && timers.has(timer[1])) return { kind: 'timer', name: timer[1], args: timer[2] };

    if (command.startsWith('%all')) {
        const match = command.match(/^%all\[([^;\]]+)(?:;\s*([^\]]+))?\]\s*(=|\+=|-=)\s*(.*)$/);
        return match ? { kind: 'batch', category: match[1], filter: match[2], operator: match[3], value: match[4] } : ignored;
    }
    if (command.startsWith('%pick') || command.startsWith('%roll')) {
        const match = command.match(/^%(pick|roll)\[(.*?)\]\s*(=|\+=|-=)\s*(.*)$/);
        return match ? { kind: 'collection', name: match[1] === 'pick' ? 'pick' : 'roll', args: match[2],
            operator: match[3], value: match[4] } : ignored;
    }
    if (command.startsWith('%new')) {
        const match = command.match(/^%new\[(.*?)(?:;\s*(.*))?\](?:\s*=\s*([\s\S]*))?$/);
        return match ? { kind: 'new', id: match[1], args: match[2], value: match[3] } : ignored;
    }
    if (command.startsWith('%equip')) {
        const match = command.match(/^%equip\[([^\]]+)\]$/);
        return match ? { kind: 'equip', args: match[1] } : { kind: 'invalid-equip' };
    }
    if (command.startsWith('%unequip')) {
        const match = command.match(/^%unequip\[([^\]]+)\]$/);
        return match ? { kind: 'unequip', args: match[1] } : ignored;
    }
    const match = command.match(/^(.+?)(?:\s*\[(.*?)\])?\s*(\+\+|--|[+\-*/%]=|=)\s*([\s\S]*)$/);
    return match ? { kind: 'assign', target: match[1], metadata: match[2], operator: match[3], value: match[4] } : ignored;
}
