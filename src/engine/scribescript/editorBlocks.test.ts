import assert from 'node:assert/strict';
import test from 'node:test';
import { editableArms, lookupParts, projectTextBlocks, replaceBlockSpan } from './editorBlocks';

test('projects testimony without losing source, including nested lookups and unknown syntax', () => {
    const source = ' _Interview_\r\n{ // keep } {${$target_suspect}.index} { $x == 1 : One | Two } {open';
    const blocks = projectTextBlocks(source);
    assert.equal(blocks.map(b => source.slice(b.start, b.end)).join(''), source);
    assert.deepEqual(blocks.filter(b => b.kind !== 'prose').map(b => b.kind), ['source', 'lookup', 'conditional', 'source']);
    assert.deepEqual(lookupParts('{${$target_suspect}.index}'), { quality: 'target_suspect', property: '.index', dynamic: true });
});

test('edits one branch without changing the surrounding testimony or other arms', () => {
    const source = 'Start { $clues > 0 :  Yes  |  Later } end';
    const block = projectTextBlocks(source)[1];
    const arm = editableArms(source.slice(block.start, block.end))[0];
    const body = { start: block.start + arm.body.start, end: block.start + arm.body.end };
    assert.equal(replaceBlockSpan(source, body, '  Revised  '), 'Start { $clues > 0 :  Revised  |  Later } end');
    assert.equal(projectTextBlocks('{ $clues : { $witness.name } | Later }')[0].kind, 'source');
    assert.equal(projectTextBlocks('{ @alias = value:detail }')[0].kind, 'source');
});
