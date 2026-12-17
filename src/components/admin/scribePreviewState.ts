import { GameEngine } from '@/engine/gameEngine';
import { QualityType, type PlayerQualities, type QualityDefinition, type WorldConfig } from '@/engine/models';

/** Convert author-entered values to disposable player qualities. */
export function previewQualities(values: unknown, defs: WorldConfig['qualities'] = {}): PlayerQualities {
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
        throw new Error('Enter a JSON object with quality IDs as keys.');
    }
    const qualities: PlayerQualities = Object.create(null);
    for (const [qualityId, value] of Object.entries(values)) {
        const type = Object.hasOwn(defs, qualityId) ? defs[qualityId].type : undefined;
        if (typeof value === 'string') {
            qualities[qualityId] = { qualityId, type: QualityType.String, stringValue: value };
            continue;
        }
        if (typeof value !== 'number' && (!value || typeof value !== 'object' || Array.isArray(value))) {
            throw new Error(`Enter a number, string, or properties for ${qualityId}.`);
        }
        const { level = 0, ...properties } = typeof value === 'number' ? { level: value } : value;
        if (typeof level !== 'number' || !Number.isFinite(level) ||
            Object.values(properties).some(prop => typeof prop !== 'string' && typeof prop !== 'number' && typeof prop !== 'boolean')) {
            throw new Error(`Enter a numeric level and scalar properties for ${qualityId}.`);
        }
        const state = { qualityId, level, text_variants: properties };
        if (type === QualityType.Pyramidal) qualities[qualityId] = { ...state, type, changePoints: 0 };
        else if (type === QualityType.Item || type === QualityType.Equipable) {
            qualities[qualityId] = { ...state, type, sources: [], spentTowardsPrune: 0 };
        } else qualities[qualityId] = { ...state, type: type === QualityType.Tracker ? type : QualityType.Counter };
    }
    return qualities;
}

/** Create a fresh engine with no connection to a saved character or world. */
export function createPreviewEngine(input: string, qualityDefs: QualityDefinition[], scopeInput = '{}'): GameEngine {
    const qualities = Object.fromEntries(qualityDefs.map(def => [def.id, def]));
    const scopes: unknown = JSON.parse(scopeInput);
    if (!scopes || typeof scopes !== 'object' || Array.isArray(scopes)) throw new Error('Enter a JSON object for scopes.');
    const { world = {}, target, targetName, account = {}, equipment = {}, roll = 50, ending = false } = scopes as Record<string, unknown>;
    if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll > 100) throw new Error('Enter a roll between 0 and 100.');
    if (targetName !== undefined && typeof targetName !== 'string') throw new Error('Enter a string for targetName.');
    if (!account || typeof account !== 'object' || Array.isArray(account) ||
        Object.values(account).some(amount => typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0)) {
        throw new Error('Enter an object of non-negative whole account balances.');
    }
    if (!equipment || typeof equipment !== 'object' || Array.isArray(equipment) ||
        Object.values(equipment).some(item => item !== null && typeof item !== 'string')) {
        throw new Error('Enter equipment as slot names with quality IDs or null.');
    }
    if (typeof ending !== 'boolean') throw new Error('Enter true or false for ending.');
    const accountState = account as Record<string, number>;
    const config: WorldConfig = {
        qualities, locations: {}, decks: {}, char_create: {}, images: {}, regions: {}, markets: {}, instruments: {}, music: {},
        accountState,
        settings: {
            accountQualities: Object.fromEntries(Object.keys(accountState).map(id => [id, id])),
            useActionEconomy: false, maxActions: 0, actionId: '', regenIntervalInMinutes: 0, regenAmount: 0,
            characterSheetCategories: [], equipCategories: [], playerName: '', playerImage: '', layoutStyle: 'nexus',
        },
    };
    const engine = new GameEngine(previewQualities(JSON.parse(input), qualities), config, equipment as Record<string, string | null>, previewQualities(world, qualities));
    if (ending) engine.beginEndingAwards();
    engine.resolutionRoll = roll;
    if (target !== undefined || targetName !== undefined) {
        engine.setTargetContext({ name: targetName, qualities: previewQualities(target ?? {}, qualities) });
    }
    return engine;
}

interface Change {
    path: string;
    before: unknown;
    after: unknown;
}

export interface PreviewStep {
    command: string;
    changes: Change[];
    errors: string[];
    trace: string[];
}

/** Run the original command list once and collect changes after each command and its expansions. */
export function previewEffects(engine: GameEngine, source: string): PreviewStep[] {
    const snapshot = () => ({
        character: engine.getQualities(), world: engine.getWorldQualities(), equipment: engine.equipment, account: engine.scopes.account ?? {},
        definitions: engine.getDynamicQualities(), timers: Object.fromEntries(engine.scheduledUpdates.entries()),
    });
    let before = structuredClone(snapshot());
    let lastError = engine.errors.length;
    let lastTrace = engine.executedEffectsLog.length;
    const steps: PreviewStep[] = [];
    engine.applyEffects(source, command => {
        const after = structuredClone(snapshot());
        const changes: Change[] = [];
        for (const scope of Object.keys(before) as (keyof typeof before)[]) {
            for (const id of new Set([...Object.keys(before[scope]), ...Object.keys(after[scope])])) {
                const from = (before[scope] as Record<string, unknown>)[id];
                const to = (after[scope] as Record<string, unknown>)[id];
                if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ path: `${scope}.${id}`, before: from, after: to });
            }
        }
        steps.push({ command, changes, errors: engine.errors.slice(lastError), trace: engine.executedEffectsLog.slice(lastTrace) });
        before = after;
        lastError = engine.errors.length;
        lastTrace = engine.executedEffectsLog.length;
    });
    return steps;
}
