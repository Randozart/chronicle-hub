import { SCOPED_REFERENCE } from '../scribescript/scopes';
// src/engine/mechanics/effectParser.ts
import { sanitizeScribeScript } from '../scribescript/utils';
import { EngineContext } from './types';
import { getCandidateIds, parseCollectionArgs } from '../scribescript/macros'; 
import { changeQuality, createNewQuality, batchChangeQuality } from './qualityOperations';
import { parseAndQueueTimerInstruction } from './scheduler';
import { equipItem } from '../equipmentRules';

function splitEffectsString(str: string): string[] {
    const result: string[] = [];
    let current = '';
    let bracketDepth = 0; 
    let braceDepth = 0;   
    let inQuote = false;
    let quoteChar = '';

    for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (inQuote) {
            current += char;
            if (char === quoteChar) inQuote = false;
        } else {
            if (char === '"' || char === "'") {
                inQuote = true; quoteChar = char; current += char;
            } else if (char === '[') {
                bracketDepth++; current += char;
            } else if (char === ']') {
                if (bracketDepth > 0) bracketDepth--; current += char;
            } else if (char === '{') {
                braceDepth++; current += char;
            } else if (char === '}') {
                if (braceDepth > 0) braceDepth--; current += char;
            } else if (char === ',' && bracketDepth === 0 && braceDepth === 0) {
                result.push(current.trim()); current = '';
            } else {
                current += char;
            }
        }
    }
    if (current.trim()) result.push(current.trim());
    return result;
}

export function parseAndApplyEffects(
    ctx: EngineContext,
    effectsString: string,
): void {
    const cleanEffectsString = sanitizeScribeScript(effectsString).replace(/\n/g, ' ');
    if (!cleanEffectsString) return;
    const effects = splitEffectsString(cleanEffectsString); 

    for (const rawEffect of effects) {
        let command = rawEffect.trim();
        if (!command) continue;

        ctx.executedEffectsLog.push(`[RESOLVING] ${command.substring(0, 50)}${command.length > 50 ? '...' : ''}`);
        const prevErrorCount = ctx.errors.length;
        if (command.includes('{')) {
            const resolved = ctx.evaluateText(command);
            if (resolved !== command) {
                command = resolved.trim();
                ctx.executedEffectsLog.push(`   -> [EXPANDED] "${command}"`);
                if (command.includes(',') && !command.match(/^%[a-zA-Z]/)) { 
                    parseAndApplyEffects(ctx, command);
                    continue;
                }
            }
        }
        const macroMatch = command.match(/^%([a-zA-Z_]+)\[(.*?)\]$/);
        if (macroMatch && ['schedule', 'reset', 'update', 'cancel'].includes(macroMatch[1])) {
            const [, cmdName, args] = macroMatch;
            ctx.executedEffectsLog.push(`[EXECUTE] Timer: ${cmdName}`);
            parseAndQueueTimerInstruction(ctx, cmdName, args);
        }
        else if (command.startsWith('%all')) {
            const batchMatch = command.match(/^%all\[([^;\]]+)(?:;\s*([^\]]+))?\]\s*(=|\+=|-=)\s*(.*)$/);
            if (batchMatch) {
                const [, catExpr, filterExpr, op, val] = batchMatch;
                const numVal = isNaN(Number(val)) ? val : Number(val);
                ctx.executedEffectsLog.push(`[EXECUTE] Batch: Category[${catExpr}] ${op} ${numVal}`);
                batchChangeQuality(ctx, catExpr, op, numVal, filterExpr);
            }
        }
        else if (command.startsWith('%pick') || command.startsWith('%roll') || command.startsWith('%all')) {
            const match = command.match(/^(%(?:pick|roll|all))\[(.*?)\]\s*(=|\+=|-=)\s*(.*)$/);
            
            if (match) {
                const [, macroName, argsStr, op, val] = match;
                const macroType = macroName.substring(1) as 'pick' | 'roll' | 'all';
                const args = argsStr.split(';').map(s => s.trim());

                const finalVal = ctx.evaluateText(val); 

                const wrapperEval = (t: string) => ctx.evaluateText(t);
                const { category, count, filter } = parseCollectionArgs(args, macroType, wrapperEval);

                const candidates = getCandidateIds(
                    category, 
                    filter, 
                    ctx.qualities, 
                    ctx.worldContent.qualities, 
                    ctx.resolutionRoll, 
                    ctx.tempAliases, 
                    ctx.errors, 
                    undefined, 
                    0, 
                    (t) => ctx.evaluateText(t || "")
                );

                if (candidates.length > 0) {
                    let selected: string[] = [];

                    if (macroType === 'roll') {
                        const pool: string[] = [];
                        candidates.forEach(qid => {
                            const q = ctx.qualities[qid];
                            if (q && 'level' in q && q.level > 0) {
                                const tickets = Math.min(q.level, 100); 
                                for(let i=0; i<tickets; i++) pool.push(qid);
                            }
                        });
                        if (pool.length > 0) {
                            for(let i=0; i<count; i++) selected.push(pool[Math.floor(Math.random() * pool.length)]);
                        }
                    } else if (macroType === 'pick') {
                        selected = candidates.sort(() => 0.5 - Math.random()).slice(0, count);
                    } else {
                        selected = candidates.slice(0, count);
                    }
                    
                    const numVal = isNaN(Number(finalVal)) ? finalVal : Number(finalVal);
                    ctx.executedEffectsLog.push(`[EXECUTE] ${macroType} [${category}] (${selected.length}) ${op} ${finalVal}`);
                    
                    for (const qid of selected) {
                        changeQuality(ctx, qid, op, numVal, {});
                    }
                } else {
                    ctx.executedEffectsLog.push(`[EXECUTE] ${macroType} [${category}]: No candidates found.`);
                }
            }
        }
        else if (command.startsWith('%new')) {
            const newMatch = command.match(/^%new\[(.*?)(?:;\s*(.*))?\](?:\s*(=)\s*([\s\S]*))?$/);
            if (newMatch) {
                const [, idExpr, argsStr, op, valStr] = newMatch;
                const newId = idExpr.trim(); 

                let finalVal: string | number = 1; 
                if (op && valStr) {
                    const trimmedValStr = valStr.trim();
                    if (!isNaN(Number(trimmedValStr)) && trimmedValStr !== "") {
                        finalVal = Number(trimmedValStr);
                    } else {
                        finalVal = trimmedValStr.replace(/^['"]|['"]$/g, "");
                    }
                }

                ctx.executedEffectsLog.push(`[EXECUTE] New: ${newId} = ${finalVal}`);


                const props: Record<string, any> = {};
                let templateId = null;

                if (argsStr) {
                    const args = argsStr.split(',').map(s => s.trim());
                    if (args.length > 0 && !args[0].includes(':')) {
                        templateId = args.shift() || null;
                    }
                    args.forEach(arg => {
                        const [k, ...vParts] = arg.split(':');
                        if (k) {
                            const rawVal = vParts.join(':').trim().replace(/^['"]|['"]$/g, "");
                            props[k.trim()] = isNaN(Number(rawVal)) || rawVal === "" ? rawVal : Number(rawVal);
                        }
                    });
                }

                if (ctx.createNewQuality) {
                    ctx.createNewQuality(newId, finalVal, templateId, props);
                } else {
                    createNewQuality(ctx, newId, finalVal, templateId, props);
                }
            }
        }
        else if (command.startsWith('%equip')) {
            // %equip[item_id; slot] — slot is optional and defaults to the item's
            // first authored category. Explicit story effects replace the slot.
            const equipMatch = command.match(/^%equip\[([^\]]+)\]$/);
            if (equipMatch) {
                const [rawItem, rawSlot] = equipMatch[1].split(';').map(part => part.trim());
                const result = equipItem(ctx, rawItem, rawSlot || undefined);
                if (result.ok) {
                    ctx.executedEffectsLog.push(`[EXECUTE] Equip: ${rawItem} -> ${result.slot}`);
                } else {
                    ctx.errors.push(result.error || 'Equip failed.');
                    ctx.executedEffectsLog.push(`[ERROR] Equip: ${result.error}`);
                }
            } else {
                ctx.errors.push('Malformed equip macro. Use %equip[item; slot].');
            }
        }
        else if (command.startsWith('%unequip')) {
            // %unequip[slot_name] — clears all equipment slots matching the given category/slot name.
            // Matches the exact slot (e.g. "main_hand") and any numbered variants (e.g. "ring", "ring_2", "ring_3").
            const unequipMatch = command.match(/^%unequip\[([^\]]+)\]$/);
            if (unequipMatch) {
                const rawSlot = ctx.evaluateText(unequipMatch[1].trim()).trim();
                let cleared = 0;
                for (const slotKey of Object.keys(ctx.equipment)) {
                    if (slotKey === rawSlot || slotKey.startsWith(rawSlot + '_')) {
                        ctx.equipment[slotKey] = null;
                        cleared++;
                    }
                }
                ctx.executedEffectsLog.push(`[EXECUTE] Unequip: ${rawSlot} (${cleared} slot(s) cleared)`);
            }
        }
        else {
            // Regex captures the Left-Hand Side (rawLhs) of the assignment, optional metadata (metaStr), the operator (op), and the Right-Hand Side (valStr).
            const assignMatch = command.match(/^(.+?)(?:\s*\[(.*?)\])?\s*(\+\+|--|[\+\-\*\/%]=|=)\s*([\s\S]*)$/);

            if (assignMatch) {
                const [, rawLhs, metaStr, op, valStr] = assignMatch;
                let qid = rawLhs.trim();
                const intrinsic = qid.startsWith('$$') ? SCOPED_REFERENCE.exec(qid) : null;
                if (qid.startsWith('$$') && (!intrinsic || intrinsic[3] || !['account', 'world'].includes(intrinsic[1]))) {
                    ctx.errors.push(`Invalid scoped effect destination '${qid}'.`);
                    continue;
                }
                if (intrinsic?.[1] === 'world') qid = `world.${intrinsic[2]}`;

                // Since we're already parsing effects, we can assume aliases and special prefixes. This also covers dynamic quality IDs, 
                // and means we don't need to resolve them here. This also covers an ID already starting without a special char, like from the %pick macro.
                if (['$', '@', '#'].includes(qid.charAt(0))) {
                    if (qid.startsWith('@')) {
                        qid = ctx.tempAliases[qid.substring(1)] || qid.substring(1);
                    } else {
                        qid = qid.substring(1);
                    }
                }
                
                // If no sigil is used, or when it is stripped, we use this as the quality ID (qid).
                // This string becomes the target ID for changeQuality, which will handle the right-hand side evaluation.

                // Parse metadata if present
                const metadata: { desc?: string; source?: string; hidden?: boolean } = {};
                if (metaStr) {
                    const metaParts = metaStr.split(',');
                    for (const part of metaParts) {
                        const [k, ...v] = part.split(':');
                        const key = k.trim().toLowerCase();
                        const val = v.join(':').trim();
                        if (key === 'desc') metadata.desc = val;
                        if (key === 'source') metadata.source = val;
                        if (key === 'hidden') metadata.hidden = true;
                    }
                }

                // Determine the value to apply (val), if applicable.
                // Can be a number or string. For ++/--, val is not needed, 
                // as the operation implies a change of 1 to be handled in changeQuality.
                let val: string | number = 0;
                if (op !== '++' && op !== '--') {
                    const rawValue = valStr.trim();
                    const evaluated = rawValue.startsWith('$$') ? ctx.evaluateText(`{${rawValue}}`) : rawValue;
                    if (evaluated !== '' && !isNaN(Number(evaluated))) {
                        val = Number(evaluated);
                    } else {
                        val = evaluated.replace(/^['"]|['"]$/g, "");
                    }
                }

                // Call changeQuality with the parsed parameters, qid, op, val, and metadata.
                if (intrinsic?.[1] === 'account') {
                    ctx.awardAccountQuality(intrinsic[2], op, val);
                } else if (qid && qid !== "nothing" && qid !== "undefined") {
                    changeQuality(ctx, qid, op, val, metadata);
                }
            }
        }
        if (ctx.errors.length > prevErrorCount) {
            const lastIdx = ctx.errors.length - 1;
            ctx.errors[lastIdx] = `${ctx.errors[lastIdx]} \n>> Context: "${command}"`;
        }
    }
}