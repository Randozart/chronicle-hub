import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateCondition } from './textProcessor';
import { PlayerQualities, QualityType } from './models';

function qualities(values: Record<string, number | string>): PlayerQualities {
    return Object.fromEntries(Object.entries(values).map(([id, value]) => [
        id,
        typeof value === 'string'
            ? { qualityId: id, type: QualityType.String, level: 0, stringValue: value, changePoints: 0 }
            : { qualityId: id, type: QualityType.Tracker, level: value, stringValue: '', changePoints: 0 },
    ])) as PlayerQualities;
}

function check(expression: string, values: Record<string, number | string>): boolean {
    return evaluateCondition(expression, qualities(values), {}, null, 0, {});
}

test('text processor keeps A && (B || C) grouped', () => {
    const expression = '$a >= 1 && ($b >= 1 || $c >= 1)';
    assert.equal(check(expression, { a: 1, b: 0, c: 1 }), true);
    assert.equal(check(expression, { a: 1, b: 0, c: 0 }), false);
});

test('text processor handles sibling parentheses and negation', () => {
    assert.equal(check('($a >= 1) && ($b >= 1)', { a: 1, b: 1 }), true);
    assert.equal(check('!($a >= 1) && ($b >= 1 || $c >= 1)', { a: 0, b: 0, c: 1 }), true);
});

test('text processor does not split quoted operators', () => {
    assert.equal(check('$name == "a || b" && $a >= 1', { name: 'a || b', a: 1 }), true);
});

test('runtime reports over-depth conditions only when the branch is reached', () => {
    const deep = '('.repeat(300) + '1' + ')'.repeat(300);
    const errors: string[] = [];
    assert.equal(evaluateCondition(`1 || ${deep}`, {}, {}, null, 0, {}, errors), true);
    assert.equal(evaluateCondition(`0 && ${deep}`, {}, {}, null, 0, {}, errors), false);
    assert.deepEqual(errors, []);
    assert.equal(evaluateCondition(`0 || ${deep}`, {}, {}, null, 0, {}, errors), false);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Boolean nesting exceeds 256 at offset 261/);
});
