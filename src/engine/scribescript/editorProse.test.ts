import assert from 'node:assert/strict';
import test from 'node:test';
import { formatProse, proseSelection } from './editorProse';
import { replaceBlockSpan } from './editorBlocks';

test('formats browser selections in CRLF source while preserving adjacent script', () => {
    const source = 'First\r\nVictim {$suspect.name}\r\n';
    const span = proseSelection(source, 6, 12);
    assert.deepEqual(span, { start: 7, end: 13 });
    assert.equal(replaceBlockSpan(source, span, formatProse(source, span, 'Highlight')), 'First\r\n[Victim] {$suspect.name}\r\n');
});

test('adds Markdown block syntax on its own lines and retains adjacent text', () => {
    assert.equal(formatProse('Intro\r\nA\r\nB\r\nEnd', { start: 7, end: 11 }, 'List'), '\r\n- A\r\n- B\r\n');
    assert.equal(formatProse('BeforeAfter', { start: 6, end: 6 }, 'Divider'), '\n\n---\n\n');
    assert.equal(formatProse('Test', { start: 0, end: 4 }, 'Bold'), '**Test**');
});
