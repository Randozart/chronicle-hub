// src/engine/audio/strudelPreprocessor.ts
//
// Preprocesses Strudel source code by evaluating {{...}} ScribeScript template
// expressions and substituting them with their computed values before the code
// is sent to the Strudel REPL.
//
// Example:
//   note("c3 e3").s("piano").cpm({{$bpm}}).gain({{$volume * 0.8}})
// with qualities { bpm: { level: 120 }, volume: { level: 1.0 } }
// becomes:
//   note("c3 e3").s("piano").cpm(120).gain(0.8)

import type { PlayerQualities, QualityDefinition } from '@/engine/models';
import { SCOPED_REFERENCE, SCOPED_TOKEN, type ScribeScopes } from '../scribescript/scopes';
import { evaluateCondition, evaluateText, readScribeVariable } from '../textProcessor';

export interface ScoreScribeContext {
    definitions?: Record<string, QualityDefinition>;
    scopes?: ScribeScopes;
}

const SCORE_REFERENCE = new RegExp(String.raw`${SCOPED_TOKEN}|(?:\$\$?|#)[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)*`, 'g');
const QUALITY_REFERENCE = /^[$#][a-zA-Z_][\w]*(?:\.[\w]+)*$/;

function formatScoreVariable(value: string | number, before: string, after: string): string {
    if (typeof value !== 'string') return String(value);
    const quoted = JSON.stringify(value);
    const leftQuote = before.slice(-1);
    // Keep traditional templates placed directly inside a JS string literal.
    if (leftQuote === after[0] && (leftQuote === "'" || leftQuote === '"')) {
        const content = quoted.slice(1, -1);
        return leftQuote === "'" ? content.replace(/'/g, "\\'") : content;
    }
    return quoted;
}

/**
 * Builds a variable context from PlayerQualities for use in expression evaluation.
 * $varName → numeric level
 * $$varName → string value
 */
function buildContext(qualities: PlayerQualities): Record<string, unknown> {
    const ctx: Record<string, unknown> = {};
    for (const [key, q] of Object.entries(qualities)) {
        if (!q) continue;
        ctx[`$${key}`] = (q as any).level ?? 0;
        ctx[`$$${key}`] = (q as any).stringValue ?? '';
        // Also available without prefix for convenience
        ctx[key] = (q as any).level ?? 0;
    }
    return ctx;
}

/**
 * Evaluates a single expression string in the given variable context.
 * Any $varName or $$varName references not present in ctx default to 0
 * instead of throwing a ReferenceError.
 * Returns the result as a string, or throws on error.
 */
function evaluateExpression(expression: string, ctx: Record<string, unknown>): string {
    // Pre-scan for $varName / $$varName and inject 0 defaults for any that are missing
    const ctxWithDefaults: Record<string, unknown> = { ...ctx };
    const varRe = /\$\$?[a-zA-Z_][a-zA-Z0-9_]*/g;
    let m: RegExpExecArray | null;
    while ((m = varRe.exec(expression)) !== null) {
        if (!(m[0] in ctxWithDefaults)) {
            ctxWithDefaults[m[0]] = 0;
        }
    }
    const keys = Object.keys(ctxWithDefaults);
    const values = Object.values(ctxWithDefaults);
    // eslint-disable-next-line no-new-func
    const fn = new Function(...keys, `"use strict"; return (${expression});`);
    const result = fn(...values);
    return String(result);
}

/**
 * Resolves ScribeScript conditional blocks in an audio ref string, returning
 * the list of all comma-separated options after conditional evaluation.
 *
 * Example: "{ $combat > 5 : battle_a, battle_b | ambient_a }" with combat=8
 * → ["battle_a", "battle_b"]
 *
 * Used by playlist cycling logic so callers can iterate through tracks in order
 * rather than picking one at random each time.
 */
export function resolveAudioRefList(
    ref: string | undefined,
    qualities: PlayerQualities,
    context?: ScoreScribeContext
): string[] {
    if (!ref) return [];
    const ctx = buildContext(qualities);

    // Evaluate { condition : branch_a | branch_b } blocks (single-level)
    const resolved = ref.replace(/\{([^{}]*)\}/g, (_match, content: string) => {
        const colonIdx = content.indexOf(':');
        if (colonIdx === -1) return _match;
        const condition = content.slice(0, colonIdx).trim();
        const branches = content.slice(colonIdx + 1).split('|');
        try {
            const isTrue = evaluateScoreCondition(condition, qualities, ctx, context);
            return (isTrue ? (branches[0] ?? '') : (branches[1] ?? '')).trim();
        } catch {
            return _match;
        }
    });

    return resolved.split(',').map(s => s.trim()).filter(Boolean);
}

/**
 * Resolves an audio reference string, which may be:
 *  - A plain ID/URL:  "track_a"
 *  - A comma-separated playlist:  "track_a, track_b, track_c"  (one picked at random)
 *  - A ScribeScript conditional:  "{ $combat > 5 : combat_track | ambient_track }"
 *  - Any combination of the above after conditional resolution
 *
 * Returns a single resolved string (the chosen ID/URL), or undefined when the
 * input is empty or resolves to an empty value.
 */
export function resolveAudioRef(
    ref: string | undefined,
    qualities: PlayerQualities,
    context?: ScoreScribeContext
): string | undefined {
    const options = resolveAudioRefList(ref, qualities, context);
    if (options.length === 0) return undefined;
    return options[Math.floor(Math.random() * options.length)];
}

function evaluateScoreFormula(
    expression: string, qualities: PlayerQualities, legacyContext: Record<string, unknown>, context?: ScoreScribeContext,
): string {
    if (!expression.includes('$$') && !expression.includes('#')) return evaluateExpression(expression, legacyContext);
    const bound = { ...legacyContext };
    let scopeIndex = 0;
    const tokens = new RegExp(String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|${SCORE_REFERENCE.source}`, 'g');
    const formula = expression.replace(tokens, ref => {
        if (!SCOPED_REFERENCE.test(ref) && !ref.startsWith('#')) return ref;
        const value = readScribeVariable(ref, qualities, context?.definitions ?? {}, context?.scopes);
        if (typeof value === 'string' && value.startsWith('[Unknown:')) throw new Error(`Unknown score reference ${ref}`);
        const key = `__chronicle_scope_${scopeIndex++}`;
        bound[key] = value;
        return key;
    });
    return evaluateExpression(formula, bound);
}

function evaluateScoreCondition(
    condition: string, qualities: PlayerQualities, legacyContext: Record<string, unknown>, context?: ScoreScribeContext,
): boolean {
    // Existing audio templates can use JS operators and bare $$string values.
    if (!condition.includes('$$') || [...condition.matchAll(SCORE_REFERENCE)].every(([ref]) => !ref.startsWith('$$') || SCOPED_REFERENCE.test(ref))) {
        if (!/[?]/.test(condition) && !/===|!==/.test(condition)) {
            return evaluateCondition(condition, qualities, context?.definitions, null, 0,
                {}, undefined, undefined, 0, context?.scopes);
        }
    }
    const result = evaluateScoreFormula(condition, qualities, legacyContext, context);
    return result !== 'false' && result !== '0' && result.trim() !== '';
}

/**
 * Use native ScribeScript for quality references and conditional templates.
 * Existing JavaScript formulae and bare $$string aliases remain supported.
 */
export function preprocessStrudelSource(
    source: string,
    qualities: PlayerQualities,
    context?: ScoreScribeContext
): string {
    const legacyContext = buildContext(qualities);
    return source.replace(/\{\{([\s\S]*?)\}\}/g, (original, expression: string, index: number) => {
        const trimmed = expression.trim();
        try {
            if (SCOPED_REFERENCE.test(trimmed) || QUALITY_REFERENCE.test(trimmed)) {
                const value = readScribeVariable(trimmed, qualities, context?.definitions ?? {}, context?.scopes);
                if (typeof value === 'string' && value.startsWith('[Unknown:')) return original;
                return formatScoreVariable(value, source.slice(0, index), source.slice(index + original.length));
            }
            const conditional = !trimmed.includes('?') &&
                trimmed.match(/^([\s\S]+?)\s*:\s*([\s\S]+?)\s*\|\s*([\s\S]+)$/);
            if (conditional) {
                const [, check, yes, no] = conditional;
                if (no.includes(':') && !/===|!==/.test(trimmed)) {
                    return evaluateText(`{${trimmed}}`, qualities, context?.definitions ?? {}, null, 0,
                        {}, undefined, undefined, 0, undefined, context?.scopes);
                }
                return (evaluateScoreCondition(check, qualities, legacyContext, context) ? yes : no).trim();
            }
            return evaluateScoreFormula(trimmed, qualities, legacyContext, context);
        } catch {
            return original;
        }
    });
}

/** Finds the distinct numeric and text quality references in score templates. */
export function extractStrudelVariables(source: string): string[] {
    const names = new Set<string>();
    for (const [, expression] of source.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
        for (const [reference] of expression.matchAll(SCORE_REFERENCE)) {
            names.add(reference);
        }
    }
    return [...names];
}
