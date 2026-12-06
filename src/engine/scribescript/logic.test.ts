import assert from 'node:assert/strict';
import test from 'node:test';
import { PlayerQualities, QualityType } from '../models';
import { evaluateCondition } from './logic';

function qualities(values: Record<string, number | string>): PlayerQualities {
    return Object.fromEntries(Object.entries(values).map(([id, value]) => [
        id,
        typeof value === 'string'
            ? { qualityId: id, type: QualityType.String, level: 0, stringValue: value, changePoints: 0 }
            : { qualityId: id, type: QualityType.Tracker, level: value, stringValue: '', changePoints: 0 },
    ])) as PlayerQualities;
}

const evaluator = ((text: string) => text) as never;

function check(expression: string, values: Record<string, number | string>): boolean {
    return evaluateCondition(expression, qualities(values), {}, null, 0, {}, [], undefined, 0, evaluator);
}

test('A && (B || C) keeps the OR grouped', () => {
    const expression = '$a >= 1 && ($b >= 1 || $c >= 1)';
    assert.equal(check(expression, { a: 1, b: 0, c: 1 }), true);
    assert.equal(check(expression, { a: 1, b: 0, c: 0 }), false);
    assert.equal(check(expression, { a: 0, b: 1, c: 1 }), false);
});

test('top-level OR and nested AND keep precedence', () => {
    const expression = '($a >= 1 && $b >= 1) || ($c >= 1 && $d >= 1)';
    assert.equal(check(expression, { a: 1, b: 1, c: 0, d: 0 }), true);
    assert.equal(check(expression, { a: 0, b: 1, c: 1, d: 1 }), true);
    assert.equal(check(expression, { a: 0, b: 1, c: 1, d: 0 }), false);
});

test('sibling parentheses are not mistaken for a wrapping pair', () => {
    assert.equal(check('($a >= 1) && ($b >= 1)', { a: 1, b: 1 }), true);
    assert.equal(check('($a >= 1) && ($b >= 1)', { a: 1, b: 0 }), false);
});

test('negation applies to the whole grouped expression', () => {
    const expression = '!($a >= 1) && ($b >= 1 || $c >= 1)';
    assert.equal(check(expression, { a: 0, b: 0, c: 1 }), true);
    assert.equal(check(expression, { a: 1, b: 1, c: 1 }), false);
});

test('quoted boolean-like text is not split', () => {
    assert.equal(check('$name == "a || b" && $a >= 1', { name: 'a || b', a: 1 }), true);
    assert.equal(check('$name == "a && b" || $a >= 1', { name: 'other', a: 1 }), true);
});
