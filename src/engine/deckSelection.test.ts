import assert from 'node:assert/strict';
import test from 'node:test';
import { openSlots, selectWeightedUnique } from './deckSelection';

test('openSlots reports only positive capacity', () => {
    assert.equal(openSlots(3, 0), 3);
    assert.equal(openSlots(3, 2), 1);
    assert.equal(openSlots(3, 3), 0);
    assert.equal(openSlots(3, 4), 0);
    assert.equal(openSlots(0, 0), 0);
    assert.equal(openSlots(Number.NaN, 0), 0);
});

test('weighted selection never repeats a candidate', () => {
    const candidates = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const picked = selectWeightedUnique(candidates, 3, () => 1, () => 0);
    assert.deepEqual(picked.map(item => item.id), ['a', 'b', 'c']);
});

test('partial hands deal only the available candidates', () => {
    const picked = selectWeightedUnique([{ id: 'only' }], 3, () => 1, () => 0);
    assert.deepEqual(picked.map(item => item.id), ['only']);
});

test('count zero and negative counts select nothing', () => {
    assert.deepEqual(selectWeightedUnique([{ id: 'a' }], 0, () => 1), []);
    assert.deepEqual(selectWeightedUnique([{ id: 'a' }], -2, () => 1), []);
});

test('weights influence deterministic selection and then fall back to remainder', () => {
    const candidates = [{ id: 'rare' }, { id: 'common' }];
    const weights: Record<string, number> = { rare: 1, common: 9 };
    const rolls = [0.05, 0];
    const picked = selectWeightedUnique(
        candidates,
        2,
        item => weights[item.id],
        () => rolls.shift() ?? 0,
    );
    assert.deepEqual(picked.map(item => item.id), ['rare', 'common']);
});
