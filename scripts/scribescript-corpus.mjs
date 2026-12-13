import { createHash } from 'node:crypto';

const conditions = new Set(['visible_if', 'unlock_if', 'draw_condition', 'autofire_if', 'visible', 'condition']);
const text = new Set([
    'text', 'metatext', 'short', 'name', 'description', 'pass_long', 'fail_long',
    'pass_meta', 'fail_meta', 'lock_message', 'meta', 'image_code', 'tags', 'max',
    'bonus', 'increase_description', 'decrease_description', 'musicTrackId',
    'menuMusicTrackId', 'hand_size', 'draw_mode', 'challenge',
]);

/** Classify executable fields without interpreting asset URLs as script. */
function fieldKind(key, parent) {
    if (key.endsWith('_quality_change') || key === 'world_start_effects') return 'effects';
    if (conditions.has(key)) return 'condition';
    if (key === 'rule' && ['static', 'string'].includes(parent.type)) return 'text';
    if (text.has(key) || key === 'variant') return 'text';
    return undefined;
}

/** Retain source paths and the owning quality for self-relative fields. */
function* fields(value, path, self, variant = false) {
    for (const [key, child] of Object.entries(value ?? {})) {
        const part = Array.isArray(value) && child?.id != null ? child.id : key;
        const nextPath = [...path, part];
        const kind = fieldKind(variant ? 'variant' : key, value);
        if (typeof child === 'string' && child.trim() && kind) {
            yield { path: nextPath, self, kind, source: child };
        } else if (key === 'tags' && Array.isArray(child)) {
            for (const [index, source] of child.entries()) {
                if (typeof source === 'string') yield { path: [...nextPath, index], self, kind: 'text', source };
            }
        } else if (child && typeof child === 'object') {
            yield* fields(child, nextPath, self, key === 'text_variants');
        }
    }
}

/** Reset deterministic random draws for each observation and restore process state. */
function deterministic(seed, action) {
    let state = seed;
    let draws = 0;
    const random = Math.random;
    const now = Date.now;
    const warn = console.warn;
    const warnings = [];
    Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        draws++;
        return state / 2 ** 32;
    };
    Date.now = () => 1_800_000_000_000;
    console.warn = (...args) => warnings.push(args.map(String).join(' '));
    try {
        return { ...action(), draws, warnings };
    } finally {
        Math.random = random;
        Date.now = now;
        console.warn = warn;
    }
}

/** Sample a compact set of declared qualities plus the exact self context for each field. */
function configuredState(defs, level) {
    return Object.fromEntries(Object.entries(defs).sort(([a], [b]) => a.localeCompare(b))
        .slice(0, 24).map(([id, def]) => [id, qualityState(id, def, level)]));
}

function qualityState(id, def, level) {
    return { qualityId: id, type: def.type, level, changePoints: 0, sources: [], spentTowardsPrune: 0,
        stringValue: level ? 'Sample' : '' };
}

function makeEngine(Engine, state, cfg, worldState) {
    return new Engine(state, { ...cfg, qualities: { ...cfg.qualities } }, {}, structuredClone(worldState));
}

function digest(value) {
    const json = JSON.stringify(value, (_key, v) => {
        if (v === undefined) return { $parityType: "undefined" };
        if (typeof v === "number" && (!Number.isFinite(v) || Object.is(v, -0))) {
            return { $parityType: "number", value: Object.is(v, -0) ? "-0" : String(v) };
        }
        return v;
    });
    return createHash("sha256").update(json).digest("base64url");
}

function runtime(engine) {
    return {
        qualities: engine.getQualities(),
        worldQualities: engine.getWorldQualities(),
        dynamic: engine.getDynamicQualities(),
        changes: engine.changes,
        scheduled: engine.scheduledUpdates,
        equipment: engine.equipment,
        trace: engine.executedEffectsLog,
    };
}

/** Compare field evaluation and actual option resolution under independent states. */
export function evaluateCorpus(Engine, data) {
    if (!data.world?.content || !Array.isArray(data.storylets)) throw new Error('Expected a ChronicleHub world export');
    const { qualities = {}, images: _images, ...content } = data.world.content;
    const cfg = { ...content, images: {}, qualities, settings: data.world.settings ?? {} };
    const worldState = data.world.worldState ?? {};
    const events = [...data.storylets, ...(data.opportunities ?? [])];
    const fieldsToRun = [
        ...fields(data.storylets, ['storylets']),
        ...fields(data.opportunities, ['opportunities']),
        ...fields(cfg.settings, ['settings']),
        ...fields(content, ['content']),
        ...Object.entries(qualities).flatMap(([id, q]) => [...fields(q, ['qualities', id], id)]),
    ];
    const states = [
        { name: 'empty', level: 0, values: {}, seed: 1 },
        { name: 'low', level: 1, values: configuredState(qualities, 1), seed: 17 },
        { name: 'high', level: 6, values: configuredState(qualities, 6), seed: 997 },
    ];
    const cases = [];
    let withErrors = 0;
    let optionResolutions = 0;
    const observe = (path, state, run, writes = false) => {
        const result = deterministic(state.seed, () => {
            const engine = makeEngine(Engine, state.values, cfg, worldState);
            const output = run(engine);
            return { output, errors: engine.errors, aliases: engine.tempAliases, ...(writes ? runtime(engine) : {}) };
        });
        if (result.errors.length) withErrors++;
        // Canonical hashes keep per-field and per-state evidence compact for large worlds.
        const digests = Object.fromEntries(Object.entries(result).map(([key, value]) => [
            key, digest(value),
        ]));
        cases.push({ path, state: state.name, seed: state.seed, result: digests });
    };

    for (const state of states) {
        for (const field of fieldsToRun) {
            observe(field.path.join('/'), state, engine => {
                const self = field.self ? { qid: field.self, state: state.values[field.self] ??
                    qualityState(field.self, qualities[field.self], state.level) } : undefined;
                if (field.kind === 'condition') return engine.evaluateCondition(field.source, self);
                if (field.kind === 'effects') return engine.applyEffects(field.source);
                return engine.evaluateText(field.source, self);
            }, field.kind === 'effects');
        }
        // Run both result render and ordered effects for every option. Eligibility
        // is compared independently through visible_if and unlock_if.
        for (const event of events) {
            for (const option of event.options ?? []) {
                observe(`resolve/${event.id}/${option.id}`, state, engine => engine.resolveOption(event, option), true);
                optionResolutions++;
            }
        }
    }
    return { cases, summary: { fields: fieldsToRun.length, states: states.length, comparisons: cases.length,
        optionResolutions, observationsWithErrors: withErrors } };
}
