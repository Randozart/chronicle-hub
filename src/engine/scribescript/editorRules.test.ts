import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewEngine, previewEffects } from '../../components/admin/scribePreviewState';
import { QualityType } from '../models';
import { appendListItem, projectEffects, projectGate, removeListItem, swapAdjacent, trimSpan } from './editorRules';

const definitions = ['a', 'b', 'c'].map(id => ({ id, name: id, type: QualityType.Counter }));

test('condition projection follows legacy comma spans and observes only reached nodes', () => {
    const source = '  $a == 0,\r\n ($b == 0 || !$c) , $a > 0';
    const tree = projectGate(source);
    assert.equal(tree?.kind, 'implicit');
    const visited: Array<[string, boolean]> = [];
    const engine = createPreviewEngine('{}', definitions);
    assert.equal(engine.evaluateCondition(source, undefined, (node, passed) => {
        if (node.kind === 'leaf') {
            const span = trimSpan(source, node);
            visited.push([source.slice(span.start, span.end), passed]);
        }
    }), false);
    assert.deepEqual(visited, [['$a == 0', true], ['$b == 0', true], ['$a > 0', false]]);
    assert.equal(projectGate('$a && '), null);
    assert.equal(projectGate('$a && ($b'), null);
    assert.equal(projectGate('($a, $b)'), null);
    assert.equal(projectGate('($a), $b,'), null);
});

test('effect edits preserve the authored separators and opaque commands', () => {
    const source = '  $a += 1,\r\n  %new[b; label:one, index:2], $c = "a,b"  ';
    const spans = projectEffects(source);
    assert.ok(spans);
    assert.equal(swapAdjacent(source, spans[0], spans[1]), '  %new[b; label:one, index:2],\r\n  $a += 1, $c = "a,b"  ');
    assert.equal(removeListItem(source, spans, 1), '  $a += 1,\r\n  $c = "a,b"  ');
    assert.equal(appendListItem(source, spans[2], ',', '$b = 2'), '  $a += 1,\r\n  %new[b; label:one, index:2], $c = "a,b", $b = 2  ');
    assert.equal(projectEffects('$a = 1, {// hidden, comment } $b = 2'), null);
    assert.equal(projectEffects('$a = 1,, $b = 2'), null);
    assert.equal(projectEffects('%equip['), null);
});

test('effect preview reports expanded writes as one step and leaves other runs disposable', () => {
    const source = '$a += 1, { $a == 3 : $b = 4, $a = 5 }, $c = {$a}, %equip[]';
    const input = '{"a":2}';
    const first = createPreviewEngine(input, definitions);
    const steps = previewEffects(first, source);
    assert.deepEqual(steps.map(step => step.changes.map(change => change.path)), [
        ['character.a'], ['character.a', 'character.b'], ['character.c'], [],
    ]);
    assert.match(steps[3].errors.join('\n'), /Malformed equip macro/);
    const standard = createPreviewEngine(input, definitions);
    standard.applyEffects(source);
    assert.deepEqual(first.getQualities(), standard.getQualities());
    assert.deepEqual(first.errors, standard.errors);
    assert.deepEqual(first.executedEffectsLog, standard.executedEffectsLog);

    const reordered = createPreviewEngine(input, definitions);
    previewEffects(reordered, '$c = {$a}, $a += 1');
    assert.equal(reordered.evaluateText('{$c}'), '2');
    assert.equal(createPreviewEngine(input, definitions).evaluateText('{$a}'), '2');
});

test('preview state supplies account, world and target scopes and rejects malformed inputs', () => {
    const input = '{"a":2}';
    const scopes = '{"world":{"a":3},"target":{"a":4},"targetName":"June","account":{"b":5},"roll":20}';
    const engine = createPreviewEngine(input, definitions, scopes);
    assert.equal(engine.evaluateText('{$a} {$$world.a} {$target.a} {$target.name} {$$account.b}'), '2 3 4 June 5');
    assert.equal(engine.resolutionRoll, 20);
    assert.throws(() => createPreviewEngine('[]', definitions), /quality IDs/);
    assert.throws(() => createPreviewEngine(input, definitions, '{"roll":-1}'), /roll between/);
});
