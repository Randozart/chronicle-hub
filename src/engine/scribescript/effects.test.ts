import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../gameEngine';
import { QualityType, type WorldConfig } from '../models';
import { parseEffectCommand, parseEffectList } from './effects';

test('splits only top-level effect separators and keeps comment and newline rules', () => {
    assert.deepEqual([...parseEffectList('{// cut { nested }}$note = "left,right",\n{ 1 : $a = 1, $b = 2 }, ,%new[x; mark:1, index:2]')], [
        '$note = "left,right"', '{ 1 : $a = 1, $b = 2 }', '%new[x; mark:1, index:2]',
    ]);
});

test('classifies command arguments without executing expressions', () => {
    assert.deepEqual(parseEffectCommand('$score [source:case, hidden] += 3'), {
        kind: 'assign', target: '$score', metadata: 'source:case, hidden', operator: '+=', value: '3',
    });
    assert.deepEqual(parseEffectCommand('%new[note; record, index:2] = text'), {
        kind: 'new', id: 'note', args: 'record, index:2', value: 'text',
    });
    assert.equal(parseEffectCommand('%equip[]').kind, 'invalid-equip');
    assert.equal(parseEffectCommand('%all[bad'), parseEffectCommand('%new[bad'));
});

test('resolves generated statements before later siblings read their effects', () => {
    const qualitiesConfig = {
        a: { id: 'a', name: 'A', type: QualityType.Counter },
        b: { id: 'b', name: 'B', type: QualityType.Counter },
    };
    const world: WorldConfig = {
        qualities: qualitiesConfig,
        locations: {}, decks: {}, char_create: {}, images: {}, regions: {},
        markets: {}, instruments: {}, music: {},
        settings: {
            useActionEconomy: false, maxActions: 0, actionId: '',
            regenIntervalInMinutes: 0, regenAmount: 0,
            characterSheetCategories: [], equipCategories: [],
            playerName: '', playerImage: '', layoutStyle: 'nexus',
        },
    };
    const engine = new GameEngine({}, world);
    engine.applyEffects('$a = 1, { $a == 1 : $a = 2, $b = 3 }, { $a == 2 && $b == 3 : $a += 5 }, %equip[]');
    const qualities = engine.getEffectiveQualitiesProxy();
    assert.equal('level' in qualities.a ? qualities.a.level : undefined, 7);
    assert.equal('level' in qualities.b ? qualities.b.level : undefined, 3);
    assert.deepEqual(engine.errors, ['Malformed equip macro. Use %equip[item; slot]. \n>> Context: "%equip[]"']);
    assert.deepEqual(engine.executedEffectsLog.filter(line => line.startsWith('[RESOLVING]')), [
        '[RESOLVING] $a = 1', '[RESOLVING] { $a == 1 : $a = 2, $b = 3 }',
        '[RESOLVING] $a = 2', '[RESOLVING] $b = 3',
        '[RESOLVING] { $a == 2 && $b == 3 : $a += 5 }', '[RESOLVING] %equip[]',
    ]);
});
