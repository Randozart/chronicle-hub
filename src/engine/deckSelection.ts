/** Return how many cards may be dealt without exceeding the hand limit. */
export function openSlots(handSize: number, handLength: number): number {
    const size = Math.floor(handSize);
    const held = Math.floor(handLength);
    if (!Number.isFinite(size) || size <= 0) return 0;
    return Math.max(0, size - Math.max(0, held));
}

/**
 * Draw up to `count` distinct candidates with weighted selection and no
 * replacement. Each item's weight is clamped to at least one; removing a
 * selected item makes the remaining weights relative to the reduced pool.
 */
export function selectWeightedUnique<T>(
    candidates: readonly T[],
    count: number,
    weightOf: (candidate: T) => number,
    random: () => number = Math.random,
): T[] {
    const target = Math.min(Math.max(0, Math.floor(count)), candidates.length);
    if (target === 0) return [];

    const pool = candidates.map(candidate => ({
        candidate,
        weight: Math.max(1, Math.floor(weightOf(candidate)) || 1),
    }));
    const selected: T[] = [];

    while (selected.length < target && pool.length > 0) {
        const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
        let ticket = random() * total;
        let index = 0;
        for (; index < pool.length; index += 1) {
            ticket -= pool[index].weight;
            if (ticket < 0) break;
        }
        if (index >= pool.length) index = pool.length - 1;
        selected.push(pool[index].candidate);
        pool.splice(index, 1);
    }

    return selected;
}
