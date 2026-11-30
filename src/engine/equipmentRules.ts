import { PlayerQualities, QualityType, WorldConfig } from './models';

/** Minimal host surface shared by GameEngine and the manual equip route. */
export interface EquipHost {
    qualities: PlayerQualities;
    equipment: Record<string, string | null>;
    worldContent: WorldConfig;
    evaluateText: (text: string) => string;
    evaluateCondition: (condition: string | undefined) => boolean;
}

export interface EquipResult {
    ok: boolean;
    slot?: string;
    error?: string;
}

/** Strip wildcard/count suffixes from an equipCategories entry. */
function declaredSlotBase(raw: string): string {
    return raw.trim().replace(/\s*\*.*$/, '');
}

/** Resolve the base slot name for a concrete slot such as ring_2. */
export function resolveSlotBase(slot: string, equipCategories: string[]): string {
    for (const raw of equipCategories) {
        const base = declaredSlotBase(raw);
        if (base && (slot === base || slot.startsWith(base + '_'))) return base;
    }
    return slot.replace(/_\d+$/, '');
}

/** Return the item's authored slot categories in declaration order. */
export function allowedItemSlots(itemDefinition: { category?: string }): string[] {
    return (itemDefinition.category || '')
        .split(',')
        .map(slot => slot.trim())
        .filter(Boolean);
}

/** Check a concrete slot against the item's comma-separated categories. */
export function slotMatchesItem(itemDefinition: { category?: string }, slot: string): boolean {
    return allowedItemSlots(itemDefinition).some(
        category => slot === category || slot.startsWith(category + '_'),
    );
}

/**
 * Equip an owned Equipable into a slot after validating type, ownership,
 * slot compatibility, declared equipment categories, and slot unlock rules.
 * Explicit story effects replace whatever occupies the target slot, matching
 * the force_equip acquisition tag rather than the polite auto_equip behavior.
 */
export function equipItem(host: EquipHost, rawItem: string, rawSlot?: string): EquipResult {
    const itemId = host.evaluateText(rawItem).trim().replace(/^['"]|['"]$/g, '');
    if (!itemId) return { ok: false, error: 'Equip effect is missing an item id.' };

    const itemDefinition = host.worldContent.qualities[itemId];
    if (!itemDefinition) {
        return { ok: false, error: `Equip effect references unknown item '${itemId}'.` };
    }
    if (itemDefinition.type !== QualityType.Equipable) {
        return { ok: false, error: `'${itemId}' is not an Equipable.` };
    }

    const requested = rawSlot
        ? host.evaluateText(rawSlot).trim().replace(/^['"]|['"]$/g, '')
        : allowedItemSlots(itemDefinition)[0];
    if (!requested) {
        return { ok: false, error: `'${itemId}' has no equipment slot category.` };
    }
    if (!slotMatchesItem(itemDefinition, requested)) {
        return { ok: false, error: `'${itemId}' cannot go in the '${requested}' slot.` };
    }

    const equipCategories = host.worldContent.settings?.equipCategories || [];
    const baseSlot = resolveSlotBase(requested, equipCategories);
    const declaredBases = new Set(equipCategories.map(declaredSlotBase).filter(Boolean));
    if (declaredBases.size > 0 && !declaredBases.has(baseSlot)) {
        return { ok: false, error: `Equipment slot '${requested}' is not declared for this world.` };
    }

    if (host.equipment[requested] === itemId) {
        return { ok: true, slot: requested };
    }

    const ownedState = host.qualities[itemId];
    const owned = ownedState && 'level' in ownedState ? ownedState.level : 0;
    const alreadyEquipped = Object.values(host.equipment).filter(id => id === itemId).length;
    if (owned <= alreadyEquipped) {
        return { ok: false, error: `Character does not own an unequipped copy of '${itemId}'.` };
    }

    const slotDefinition = host.worldContent.categories?.[baseSlot];
    if (slotDefinition?.unlock_if && !host.evaluateCondition(slotDefinition.unlock_if)) {
        return { ok: false, error: `Equipment slot '${baseSlot}' is locked.` };
    }

    host.equipment[requested] = itemId;
    return { ok: true, slot: requested };
}
