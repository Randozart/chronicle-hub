import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from './gameEngine';
import { PlayerQualities, QualityType, WorldConfig } from './models';

function buildWorld(): WorldConfig {
    return {
        qualities: {
            sword: {
                id: 'sword', name: 'Sword', text: '', options: [],
                type: QualityType.Equipable, category: 'main_hand',
            },
            ring: {
                id: 'ring', name: 'Ring', text: '', options: [],
                type: QualityType.Equipable, category: 'ring',
            },
            potion: {
                id: 'potion', name: 'Potion', text: '', options: [],
                type: QualityType.Item, category: 'main_hand',
            },
        },
        settings: {
            equipCategories: ['main_hand', 'ring * 2'],
        },
        categories: {
            main_hand: {},
            ring: {},
        },
        locations: {},
        decks: {},
        storylets: {},
    } as unknown as WorldConfig;
}

function buildQualities(): PlayerQualities {
    return {
        sword: { qualityId: 'sword', type: QualityType.Equipable, level: 1, stringValue: '', changePoints: 0 },
        ring: { qualityId: 'ring', type: QualityType.Equipable, level: 2, stringValue: '', changePoints: 0 },
        potion: { qualityId: 'potion', type: QualityType.Item, level: 1, stringValue: '', changePoints: 0 },
    } as unknown as PlayerQualities;
}

function engineWith(equipment: Record<string, string | null> = {}): GameEngine {
    return new GameEngine(buildQualities(), buildWorld(), equipment);
}

test('equip macro infers the first authored slot', () => {
    const engine = engineWith();
    engine.applyEffects('%equip[sword]');
    assert.equal(engine.equipment.main_hand, 'sword');
    assert.deepEqual(engine.errors, []);
});

test('equip macro accepts an explicit numbered slot and enforces copies owned', () => {
    const engine = engineWith();
    engine.applyEffects('%equip[ring; ring_2]');
    engine.applyEffects('%equip[ring; ring]');
    assert.equal(engine.equipment.ring_2, 'ring');
    assert.equal(engine.equipment.ring, 'ring');

    const third = engineWith();
    third.applyEffects('%equip[ring; ring]');
    third.applyEffects('%equip[ring; ring_2]');
    third.applyEffects('%equip[ring; ring_3]');
    assert.match(third.errors.join(' '), /does not own an unequipped copy/);
});

test('equip macro rejects non-equipables, unknown items, and wrong slots', () => {
    const engine = engineWith();
    engine.applyEffects('%equip[potion]');
    engine.applyEffects('%equip[missing]');
    engine.applyEffects('%equip[sword; ring]');
    assert.match(engine.errors.join(' '), /not an Equipable/);
    assert.match(engine.errors.join(' '), /unknown item/);
    assert.match(engine.errors.join(' '), /cannot go in the 'ring' slot/);
});

test('equip macro rejects undeclared and locked slots', () => {
    const world = buildWorld();
    world.qualities.ring.category = 'ear';
    world.settings.equipCategories = ['main_hand'];
    const undeclared = new GameEngine(buildQualities(), world, {});
    undeclared.applyEffects('%equip[ring; ear]');
    assert.match(undeclared.errors.join(' '), /not declared for this world/);

    const lockedWorld = buildWorld();
    lockedWorld.categories = {
        ...(lockedWorld.categories || {}),
        ring: { id: 'ring', name: 'Ring', unlock_if: '$key > 0' },
    };
    const locked = new GameEngine(buildQualities(), lockedWorld, {});
    locked.applyEffects('%equip[ring; ring]');
    assert.match(locked.errors.join(' '), /slot 'ring' is locked/);
});

test('equipping the same item into the occupied slot is a no-op', () => {
    const engine = engineWith({ main_hand: 'sword' });
    engine.applyEffects('%equip[sword; main_hand]');
    assert.equal(engine.equipment.main_hand, 'sword');
    assert.deepEqual(engine.errors, []);
});
