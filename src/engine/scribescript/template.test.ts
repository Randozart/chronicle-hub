import assert from 'node:assert/strict';
import test from 'node:test';
import { QualityType, type PlayerQualities, type QualityDefinition } from '../models';
import { evaluateText } from '../textProcessor';
import { expandTemplate, parseConditionalArms } from './template';

test('expands leftmost innermost blocks with offsets in the current text', () => {
    const seen: Array<[string, number, number]> = [];
    const result = expandTemplate('a{{b}c}{d}e', (content, { start, end }) => {
        seen.push([content, start, end]);
        return content.toUpperCase();
    });
    assert.equal(result, 'aBCDe');
    assert.deepEqual(seen, [['b', 2, 5], ['Bc', 1, 5], ['d', 3, 6]]);
});

test('rescans generated braces and retains unmatched authored punctuation', () => {
    assert.equal(expandTemplate('}{outside {inside}', content => {
        if (content === 'inside') return '{generated}}';
        return content.toUpperCase();
    }), '}OUTSIDE GENERATED');
    assert.equal(expandTemplate('literal } { open', () => assert.fail()), 'literal } { open');
});

test('bounds cyclic expansion after 500 replacements', () => {
    let calls = 0;
    assert.equal(expandTemplate('{cycle}', () => {
        calls++;
        return '{cycle}';
    }), '{cycle}');
    assert.equal(calls, 500);
});

test('keeps ordered arms, nested delimiters, and missing fallback behavior', () => {
    assert.deepEqual([...parseConditionalArms(' a : one | b : { two | three } ||')], [
        { condition: 'a', body: 'one' },
        { condition: 'b', body: '{ two | three }' },
        { body: '' },
    ]);
    assert.deepEqual([...parseConditionalArms('a: x:y | default')], [
        { condition: 'a', body: 'x:y' },
        { body: 'default' },
    ]);
});

test('preserves comment removal, branch whitespace, and eager nested aliases', () => {
    const aliases: Record<string, string> = {};
    const output = evaluateText(
        'Before { // remove { this } }{ 0 : {@example = 7} ignored | " retained " } after {@example}',
        {}, {}, null, 0, aliases,
    );
    assert.equal(output, 'Before retained after 7');
    assert.equal(aliases.example, '7');
});

test('matches legacy brace expansion across malformed and generated delimiters', () => {
    const fragments = ['a', '{', '}', '{}', '{x}', ' } { ', '{{x}y}', '\n'];
    const replace = (content: string) => content === 'x' ? '{y}' : content;
    for (const a of fragments) {
        for (const b of fragments) {
            for (const c of fragments) {
                const source = a + b + c;
                let legacy = source;
                for (let step = 0; step < 500; step++) {
                    const match = legacy.match(/\{([^{}]*?)\}/);
                    if (!match) break;
                    legacy = legacy.replace(match[0], () => replace(match[1]));
                }
                assert.equal(expandTemplate(source, replace), legacy, source);
            }
        }
    }
});

test('inner lookups supply the quality ID used by outer property access', () => {
    const qualities: PlayerQualities = {
        target_suspect: { qualityId: 'target_suspect', type: QualityType.String, stringValue: 's8' },
        s8: { qualityId: 's8', type: QualityType.Counter, level: 4, text_variants: { index: 8 } },
    };
    const definitions: Record<string, QualityDefinition> = {
        s8: { id: 's8', type: QualityType.Counter, text_variants: { person_name: 'Hao Yeung' } },
    };
    assert.equal(evaluateText('Suspect {${$target_suspect}.index} — {${$target_suspect}.person_name}', qualities, definitions),
        'Suspect 8 — Hao Yeung');
});

test('rescans ScribeScript returned as a quality value before resolving its enclosing block', () => {
    const qualities: PlayerQualities = {
        clause: { qualityId: 'clause', type: QualityType.String, stringValue: '{ $score + 1 }' },
        score: { qualityId: 'score', type: QualityType.Counter, level: 5 },
    };
    assert.equal(evaluateText('Total: { {$clause} * 2 }', qualities, {}), 'Total: 12');
});
