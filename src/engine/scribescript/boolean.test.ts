import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateConditionTree, parseCondition } from './boolean';

test('records spans and preserves grouping, quoted operators, and precedence', () => {
    const source = '$a && ($b == "x || y" || !$c)';
    const tree = parseCondition(source);
    assert.equal(tree.kind, 'and');
    assert.deepEqual(tree.children.map(({ start, end }) => source.slice(start, end)),
        ['$a ', ' ($b == "x || y" || !$c)']);
    const reached: string[] = [];
    assert.equal(evaluateConditionTree(source, tree, value => {
        reached.push(value.trim());
        return value.trim() !== '$c';
    }), true);
    assert.deepEqual(reached, ['$a', '$b == "x || y"']);
});

test('Boolean tree leaves include interpolations, escaped quotes, and arithmetic', () => {
    for (const source of [
        '$name == "a \\" && b"',
        '%count[involved; $. > 0 && $. < 5] > 1',
        '($bits & 1) == 1',
        '{ $flag == 1 : a | b } == a',
    ]) {
        assert.equal(parseCondition(source).kind, 'leaf', source);
    }
});

test('only removes parentheses around a full expression', () => {
    assert.equal(parseCondition('($x) && ($y)').kind, 'and');
    assert.equal(parseCondition('(($x) || ($y))').kind, 'group');
    assert.equal(parseCondition('($x) suffix').kind, 'leaf');
});

test('bounds reached nesting with a located diagnostic', () => {
    const source = '('.repeat(300) + '$x' + ')'.repeat(300);
    assert.throws(() => evaluateConditionTree(source, parseCondition(source), () => true),
        /Boolean nesting exceeds 256 at offset 257/);
});

test('short-circuits unused branches that would exceed the depth limit', () => {
    const deep = '('.repeat(300) + '$x' + ')'.repeat(300);
    for (const [source, expected] of [[`1 || ${deep}`, true], [`0 && ${deep}`, false]] as const) {
        const reached: string[] = [];
        assert.equal(evaluateConditionTree(source, parseCondition(source), text => {
            reached.push(text.trim());
            return text.trim() === '1';
        }), expected);
        assert.deepEqual(reached, [expected ? '1' : '0']);
    }
});

test('retains the legacy interpretation of adjacent and overlapping operators', () => {
    const source = '0 ||| 0';
    const reached: string[] = [];
    assert.equal(evaluateConditionTree(source, parseCondition(source), value => {
        reached.push(value);
        return value === '';
    }), true);
    assert.deepEqual(reached, ['0 ', '']);
});
