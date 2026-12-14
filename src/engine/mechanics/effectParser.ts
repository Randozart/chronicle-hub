import { SCOPED_REFERENCE } from '../scribescript/scopes';
import { parseEffectCommand, parseEffectList } from '../scribescript/effects';
import { getCandidateIds, parseCollectionArgs } from '../scribescript/macros';
import { equipItem } from '../equipmentRules';
import { changeQuality, createNewQuality, batchChangeQuality } from './qualityOperations';
import { parseAndQueueTimerInstruction } from './scheduler';
import { EngineContext } from './types';

type Command = ReturnType<typeof parseEffectCommand>;

/** Execute statements in order, inserting generated commands before the next sibling. */
export function parseAndApplyEffects(ctx: EngineContext, source: string, afterStep?: (command: string) => void): void {
    const lists = [parseEffectList(source)];
    let topLevelCommand: string | undefined;
    while (lists.length) {
        if (afterStep && lists.length === 1 && topLevelCommand !== undefined) afterStep(topLevelCommand);
        const next = lists[lists.length - 1].next();
        if (next.done) {
            lists.pop();
            continue;
        }
        let command = next.value;
        if (afterStep && lists.length === 1) topLevelCommand = command;
        ctx.executedEffectsLog.push(`[RESOLVING] ${command.substring(0, 50)}${command.length > 50 ? '...' : ''}`);
        const previousErrors = ctx.errors.length;
        if (command.includes('{')) {
            const resolved = ctx.evaluateText(command);
            if (resolved !== command) {
                command = resolved.trim();
                ctx.executedEffectsLog.push(`   -> [EXPANDED] "${command}"`);
                if (command.includes(',') && !/^%[a-zA-Z]/.test(command)) {
                    lists.push(parseEffectList(command));
                    continue;
                }
            }
        }

        const effect = parseEffectCommand(command);
        if (effect.kind === 'assign' && !executeAssignment(ctx, effect)) continue;
        if (effect.kind !== 'assign') executeCommand(ctx, effect);
        if (ctx.errors.length > previousErrors) {
            const index = ctx.errors.length - 1;
            ctx.errors[index] = `${ctx.errors[index]} \n>> Context: "${command}"`;
        }
    }
}

/** Dispatch a parsed command to the appropriate engine operation. */
function executeCommand(ctx: EngineContext, effect: Exclude<Command, { kind: 'assign' }>): void {
    switch (effect.kind) {
        case 'timer':
            ctx.executedEffectsLog.push(`[EXECUTE] Timer: ${effect.name}`);
            parseAndQueueTimerInstruction(ctx, effect.name, effect.args);
            return;
        case 'batch': {
            const value = coerceNumber(effect.value);
            ctx.executedEffectsLog.push(`[EXECUTE] Batch: Category[${effect.category}] ${effect.operator} ${value}`);
            batchChangeQuality(ctx, effect.category, effect.operator, value, effect.filter);
            return;
        }
        case 'collection': return executeCollection(ctx, effect);
        case 'new': return executeNew(ctx, effect);
        case 'equip': return executeEquip(ctx, effect.args);
        case 'unequip': return executeUnequip(ctx, effect.args);
        case 'invalid-equip':
            ctx.errors.push('Malformed equip macro. Use %equip[item; slot].');
            return;
        case 'ignored': return;
    }
}

/** Apply an authored collection update with its original selection and draw order. */
function executeCollection(ctx: EngineContext, effect: Extract<Command, { kind: 'collection' }>): void {
    const args = effect.args.split(';').map(part => part.trim());
    const value = ctx.evaluateText(effect.value);
    const { category, count, filter } = parseCollectionArgs(args, effect.name, text => ctx.evaluateText(text));
    const candidates = getCandidateIds(
        category, filter, ctx.qualities, ctx.worldContent.qualities, ctx.resolutionRoll,
        ctx.tempAliases, ctx.errors, undefined, 0, text => ctx.evaluateText(text || ''),
    );
    if (!candidates.length) {
        ctx.executedEffectsLog.push(`[EXECUTE] ${effect.name} [${category}]: No candidates found.`);
        return;
    }
    const selected = effect.name === 'roll'
        ? rollCandidates(ctx, candidates, count)
        : candidates.sort(() => 0.5 - Math.random()).slice(0, count);
    ctx.executedEffectsLog.push(`[EXECUTE] ${effect.name} [${category}] (${selected.length}) ${effect.operator} ${value}`);
    for (const id of selected) changeQuality(ctx, id, effect.operator, coerceNumber(value), {});
}

/** Draw with replacement from up to 100 tickets per eligible quality. */
function rollCandidates(ctx: EngineContext, candidates: string[], count: number): string[] {
    const pool: string[] = [];
    for (const id of candidates) {
        const quality = ctx.qualities[id];
        if (quality && 'level' in quality) {
            const tickets = Math.min(quality.level, 100);
            for (let ticket = 0; ticket < tickets; ticket++) pool.push(id);
        }
    }
    const selected: string[] = [];
    if (pool.length) {
        for (let draw = 0; draw < count; draw++) selected.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return selected;
}

/** Preserve the legacy numeric coercion for collection values. */
function coerceNumber(value: string): string | number {
    return isNaN(Number(value)) ? value : Number(value);
}

/** Interpret the optional template and property overrides for a dynamic quality. */
function executeNew(ctx: EngineContext, effect: Extract<Command, { kind: 'new' }>): void {
    const id = effect.id.trim();
    const value = effect.value ? assignmentValue(effect.value.trim()) : 1;
    ctx.executedEffectsLog.push(`[EXECUTE] New: ${id} = ${value}`);
    const args = effect.args ? effect.args.split(',').map(part => part.trim()) : [];
    const template = args.length && !args[0].includes(':') ? args.shift() || null : null;
    const props: Record<string, string | number> = {};
    for (const arg of args) {
        const [key, ...parts] = arg.split(':');
        if (key) {
            const value = parts.join(':').trim().replace(/^['"]|['"]$/g, '');
            props[key.trim()] = value === '' ? value : coerceNumber(value);
        }
    }
    if (ctx.createNewQuality) ctx.createNewQuality(id, value, template, props);
    else createNewQuality(ctx, id, value, template, props);
}

/** Equip the named item, retaining the existing error and trace messages. */
function executeEquip(ctx: EngineContext, args: string): void {
    const [item, slot] = args.split(';').map(part => part.trim());
    const result = equipItem(ctx, item, slot || undefined);
    if (result.ok) ctx.executedEffectsLog.push(`[EXECUTE] Equip: ${item} -> ${result.slot}`);
    else {
        ctx.errors.push(result.error || 'Equip failed.');
        ctx.executedEffectsLog.push(`[ERROR] Equip: ${result.error}`);
    }
}

/** Clear an exact slot and its numbered variants. */
function executeUnequip(ctx: EngineContext, args: string): void {
    const slot = ctx.evaluateText(args.trim()).trim();
    let cleared = 0;
    for (const key of Object.keys(ctx.equipment)) {
        if (key === slot || key.startsWith(slot + '_')) {
            ctx.equipment[key] = null;
            cleared++;
        }
    }
    ctx.executedEffectsLog.push(`[EXECUTE] Unequip: ${slot} (${cleared} slot(s) cleared)`);
}

/** Read the metadata accepted by the existing quality change operation. */
function assignmentMetadata(source: string | undefined): { desc?: string; source?: string; hidden?: boolean } {
    const metadata: { desc?: string; source?: string; hidden?: boolean } = {};
    for (const part of source?.split(',') ?? []) {
        const [key, ...values] = part.split(':');
        switch (key.trim().toLowerCase()) {
            case 'desc': metadata.desc = values.join(':').trim(); break;
            case 'source': metadata.source = values.join(':').trim(); break;
            case 'hidden': metadata.hidden = true; break;
        }
    }
    return metadata;
}

/** Coerce nonblank numbers and remove legacy wrapping quotes from text. */
function assignmentValue(source: string): string | number {
    const number = Number(source);
    return Number.isNaN(number) || !source.trim() ? source.replace(/^['"]|['"]$/g, '') : number;
}

/** Resolve an assignment target and apply the existing quality mutation. */
function executeAssignment(ctx: EngineContext, effect: Extract<Command, { kind: 'assign' }>): boolean {
    let id = effect.target.trim();
    const intrinsic = id.startsWith('$$') ? SCOPED_REFERENCE.exec(id) : null;
    if (id.startsWith('$$') && (!intrinsic || intrinsic[3] || !['account', 'world'].includes(intrinsic[1]))) {
        ctx.errors.push(`Invalid scoped effect destination '${id}'.`);
        return false;
    }
    if (intrinsic?.[1] === 'world') id = `world.${intrinsic[2]}`;
    if (id.startsWith('@')) id = ctx.tempAliases[id.slice(1)] || id.slice(1);
    else if (id.startsWith('$') || id.startsWith('#')) id = id.slice(1);

    const raw = effect.value.trim();
    const value = effect.operator === '++' || effect.operator === '--' ? 0
        : assignmentValue(raw.startsWith('$$') ? ctx.evaluateText(`{${raw}}`) : raw);
    if (intrinsic?.[1] === 'account') {
        ctx.awardAccountQuality(intrinsic[2], effect.operator, value);
    } else if (id && id !== 'nothing' && id !== 'undefined') {
        changeQuality(ctx, id, effect.operator, value, assignmentMetadata(effect.metadata));
    }
    return true;
}
