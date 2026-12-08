import assert from 'node:assert/strict';
import test from 'node:test';
import { GameEngine } from '../gameEngine';
import { QualityType, type PlayerQualities, type WorldConfig } from '../models';
import { extractStrudelVariables, preprocessStrudelSource, resolveAudioRefList } from '../audio/strudelPreprocessor';

const counter = (qualityId: string, level: number): PlayerQualities[string] =>
    ({ qualityId, type: QualityType.Counter, level });
const text = (qualityId: string, stringValue: string): PlayerQualities[string] =>
    ({ qualityId, type: QualityType.String, stringValue });
const config: WorldConfig = {
    qualities: {
        gloom: { id: 'gloom', type: QualityType.Counter },
        marker: { id: 'marker', type: QualityType.Counter },
        'world.marker': { id: 'world.marker', type: QualityType.Counter },
        night: { id: 'night', type: QualityType.Counter },
        quarter: { id: 'quarter', type: QualityType.String },
    },
    settings: {
        accountQualities: { gloom: 'Gloom' },
        useActionEconomy: false,
        maxActions: 0,
        actionId: '$actions',
        regenIntervalInMinutes: 10,
        regenAmount: 0,
        characterSheetCategories: [],
        equipCategories: [],
        playerName: '',
        playerImage: '',
        layoutStyle: 'nexus',
    },
    accountState: { gloom: 5 },
    locations: {},
    decks: {},
    char_create: {},
    images: {},
    regions: {},
    markets: {},
    instruments: {},
    music: {},
};

test('scopes read independent values in prose, conditions, and arithmetic', () => {
    const engine = new GameEngine({ gloom: counter('gloom', 1), marker: counter('marker', 2) },
        config, {}, { marker: counter('marker', 3), night: counter('night', 1) });
    engine.setTargetContext({ name: 'Iria', qualities: { marker: counter('marker', 4) } });
    assert.equal(engine.evaluateText('{$marker}/{$$world.marker}/{$target.marker}/{$$target.marker}/{$$target.name}'), '2/3/4/4/Iria');
    assert.equal(engine.evaluateText('{#night + $$account.gloom}'), '6');
    assert.equal(engine.evaluateCondition('$$account.gloom >= 5 && ($$target.marker == 4 || $$world.marker == 0)'), true);
    assert.equal(engine.evaluateCondition('$$account.missing > 0'), false);
    assert.equal(engine.evaluateCondition('$$account.missing != 0'), false);
});

test('scoped writes use the correct storage and only finishing choices stage account awards', () => {
    const engine = new GameEngine({ gloom: counter('gloom', 1), marker: counter('marker', 2) }, config);
    engine.applyEffects('$$account.gloom += 100, $$target.marker = 99, $$world.marker = 3, $world.marker += 1');
    assert.equal(engine.evaluateText('{$$account.gloom}/{$marker}/{$$world.marker}'), '5/2/4');
    assert.equal(engine.takeEndingAwards(), undefined);

    engine.beginEndingAwards();
    engine.applyEffects('$$account.gloom += 2, $$account.gloom += {$$account.gloom - 6}, $$account.unknown += 20, $$account.gloom -= 20, $$account.gloom += 0.5');
    assert.equal(engine.evaluateText('{$$account.gloom}/{$gloom}'), '8/1');
    assert.deepEqual({ ...engine.takeEndingAwards() }, { gloom: 3 });
    assert.equal(engine.evaluateText('{$$account.gloom}'), '5');
    assert.equal(config.accountState?.gloom, 5);
});

test('Strudel supports native scopes, ordinary typed qualities, and old template syntax', () => {
    const qualities = { quarter: text('quarter', 'canal'), ice: counter('ice', 7) };
    const context = {
        definitions: config.qualities,
        scopes: { world: { night: counter('night', 1) }, account: { gloom: 5 } },
    };
    assert.equal(
        preprocessStrudelSource('{{$quarter}} / {{$$quarter}} / {{Math.floor($ice / 2)}} / {{$$account.gloom + 2}}', qualities, context),
        '"canal" / canal / 3 / 7',
    );
    assert.equal(preprocessStrudelSource("s('{{$quarter}}')", { quarter: text('quarter', "Iria's quay") }), "s('Iria\\'s quay')");
    assert.equal(preprocessStrudelSource('{{$$world.night > 0 : 7 | 4}}', qualities, context), '7');
    assert.equal(preprocessStrudelSource('{{$ice > 10 : 9 | $ice > 5 : 6 | 3}}', qualities, context), '6');
    assert.equal(preprocessStrudelSource('{{$$account.gloom === 5 : 6 | 3}}', qualities, context), '6');
    assert.equal(preprocessStrudelSource('{{#night + 2}}', qualities, context), '3');
    assert.equal(resolveAudioRefList('{ $$account.gloom >= 5 : a, b | c }', qualities, context).join(','), 'a,b');
    assert.deepEqual(extractStrudelVariables('{{$$world.night + $ice}} {{$$quarter}}'), ['$$world.night', '$ice', '$$quarter']);
});
