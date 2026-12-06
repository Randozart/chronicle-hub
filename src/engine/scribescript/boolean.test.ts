import assert from 'node:assert/strict';
import test from 'node:test';
import { splitTopLevelBoolean, unwrapOuterParentheses } from './boolean';

test('splits && only at top level', () => {
    assert.deepEqual(
        splitTopLevelBoolean('$a >= 1 && ($b >= 1 || $c >= 1)', '&&'),
        ['$a >= 1 ', ' ($b >= 1 || $c >= 1)'],
    );
    assert.equal(splitTopLevelBoolean('$a >= 1 && ($b >= 1 || $c >= 1)', '||'), null);
});

test('splits || only at top level', () => {
    assert.deepEqual(
        splitTopLevelBoolean('($a >= 1 && $b >= 1) || ($c >= 1 && $d >= 1)', '||'),
        ['($a >= 1 && $b >= 1) ', ' ($c >= 1 && $d >= 1)'],
    );
    assert.equal(splitTopLevelBoolean('($a >= 1 || $b >= 1) && $c >= 1', '||'), null);
});

test('ignores operators inside quotes and escaped quotes', () => {
    assert.equal(splitTopLevelBoolean('$name == "a || b" && $x >= 1', '||'), null);
    assert.deepEqual(
        splitTopLevelBoolean('$name == "a && b" && $x >= 1', '&&'),
        ['$name == "a && b" ', ' $x >= 1'],
    );
    assert.equal(splitTopLevelBoolean("$name == 'a \\' || b'", '||'), null);
});

test('only unwraps parentheses that wrap the full expression', () => {
    assert.equal(unwrapOuterParentheses('($a >= 1 && $b >= 1)'), '$a >= 1 && $b >= 1');
    assert.equal(unwrapOuterParentheses('($a >= 1) && ($b >= 1)'), null);
    assert.equal(unwrapOuterParentheses('(($a >= 1 || $b >= 1))'), '($a >= 1 || $b >= 1)');
    assert.equal(unwrapOuterParentheses('($a >= 1) || ($b >= 1)'), null);
});
