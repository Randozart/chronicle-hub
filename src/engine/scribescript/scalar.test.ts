import assert from 'node:assert/strict';
import test from 'node:test';
import { QualityType } from '../models';
import { evaluateText } from '../textProcessor';
import { evaluateScalar, evaluateScalarOrLiteral, parseScalar, ScalarSyntaxError } from './scalar';

const evaluate = (source: string) => evaluateScalar(parseScalar(source));

test('respects precedence and associativity across arithmetic and bitwise operators', () => {
    assert.equal(evaluate('2 + 3 * 4'), 14);
    assert.equal(evaluate('2 ** 3 ** 2'), 512);
    assert.equal(evaluate('20 / 2 / 2'), 5);
    assert.equal(evaluate('((0x8 >>> 1) & 7) == 4'), true);
    assert.equal(evaluate('(-3) ** 2'), 9);
    assert.equal(evaluateScalarOrLiteral('-3 ** 2'), '-3 ** 2');
    assert.equal(evaluateScalarOrLiteral('1++2'), '1++2');
    assert.equal(evaluateScalarOrLiteral('null ?? 1 || 2'), 'null ?? 1 || 2');
    assert.equal(evaluate('null ?? (1 || 2)'), 1);
});

test('preserves scalar coercion, quoted text and lazy evaluation', () => {
    assert.equal(evaluate('"1" + 2'), '12');
    assert.equal(evaluate('"1" == 1'), true);
    assert.equal(evaluate('"1" === 1'), false);
    assert.equal(evaluate('"a\\n\\u{1f642}"'), 'a\n🙂');
    assert.equal(evaluate('Math.max(3, Math.floor(4.5))'), 4);
    assert.equal(evaluate('null ?? (false ? Math.random() : "fallback")'), 'fallback');
});

test('reports malformed expressions with source offsets and limits nesting', () => {
    assert.throws(() => parseScalar('3 + )'), (error: unknown) =>
        error instanceof ScalarSyntaxError && error.offset === 4);
    assert.throws(() => parseScalar('('.repeat(70) + '1' + ')'.repeat(70)), /nesting exceeds 64/);
    assert.equal(evaluateScalarOrLiteral('ordinary prose: still prose'), 'ordinary prose: still prose');
});

test('keeps template interpolation working through the scalar evaluator', () => {
    assert.equal(evaluateText('There are {($score & 3) + 2} left.', {
        score: { qualityId: 'score', type: QualityType.Counter, level: 5 },
    }, {}), 'There are 3 left.');
});
