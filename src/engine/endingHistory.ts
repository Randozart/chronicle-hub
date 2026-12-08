import clientPromise from './database';
import type { Db } from 'mongodb';
import type { CharacterDocument, ChronicleDocument, EndingAwards, PlayerQualities, WorldConfig } from './models';

export const LEGACY_WINTERSTRIKE = 'winterstrike';

// Named ending qualities documented in the Winterstrike recovery research.
const WINTERSTRIKE_ENDING_TITLES = new Map([
    ['winterstrike_prophet', 'The Prophet'],
    ['winterstrike_ferocity_of_roses', 'The Ferocity of Roses'],
    ['winterstrike_lullaby', 'The Lullaby'],
    ['winterstrike_crescent_moon', 'The Crescent Moon'],
    ['winterstrike_death_of_art', 'The Death of Art'],
    ['winterstrike_eater_of_guards', 'The Eater of Guards'],
    ['winterstrike_miracle_of_spores', 'The Miracle of Spores'],
]);

export interface AccountEndingHistory {
    worlds: {
        storyId: string;
        title: string;
        awards?: EndingAwards;
        awardLabels?: Record<string, string>;
        endings: { id: string; name: string; count: number }[];
    }[];
}

interface Completion {
    characterId: string;
    storyId: string;
    endingId: string;
    endingName: string;
    at: Date;
    awards?: EndingAwards;
}

type ArchivedCompletion = Completion & { _id: string; userId: string };
type FinishedCharacter = Pick<CharacterDocument, 'characterId' | 'storyId' | 'ended' | 'qualities'>;

const ARCHIVE = 'endingHistory';
const rewardProjection = { 'qualities.gloom.level': 1, 'qualities.gleam.level': 1 } as const;

export function legacyRewardLevels(qualities?: PlayerQualities): EndingAwards {
    const level = (id: 'gloom' | 'gleam') => {
        const quality = qualities?.[id];
        const value = quality && 'level' in quality ? quality.level : undefined;
        return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
    };
    return { gloom: level('gloom'), gleam: level('gleam') };
}

function characterCompletion(character: FinishedCharacter): Completion | undefined {
    const { characterId, storyId, ended, qualities } = character;
    if (!ended) return;
    return {
        characterId,
        storyId,
        endingId: ended.endingId || JSON.stringify([ended.storyletId, ended.optionId]),
        endingName: ended.optionName || ended.endingId || 'A finished story',
        at: ended.at,
        awards: ended.awards ?? (storyId === LEGACY_WINTERSTRIKE ? legacyRewardLevels(qualities) : undefined),
    };
}

/** Retain the finish before removing a character. A competing delete can safely repeat this write. */
export async function archiveCharacterEnding(db: Db, userId: string, character: FinishedCharacter) {
    const completion = characterCompletion(character);
    if (!completion) return;
    const _id = JSON.stringify([userId, completion.storyId, completion.characterId]);
    await db.collection<ArchivedCompletion>(ARCHIVE).updateOne(
        { _id },
        { $setOnInsert: { ...completion, userId } },
        { upsert: true }
    );
}

/** Read characters before the archive so an ending cannot vanish during a concurrent delete. */
async function getCompletions(db: Db, userId: string, storyId?: string): Promise<Completion[]> {
    const scope = storyId ? { userId, storyId } : { userId };
    const characters = await db.collection<CharacterDocument>('characters')
        .find({ ...scope, ended: { $type: 'object' } })
        .project<FinishedCharacter>({ _id: 0, storyId: 1, characterId: 1, ended: 1, ...rewardProjection })
        .toArray();
    const [archived, chronicles] = await Promise.all([
        db.collection<ArchivedCompletion>(ARCHIVE).find(scope).toArray(),
        db.collection<ChronicleDocument>('chronicles').find(scope)
            .project<ChronicleDocument>({
                _id: 0, storyId: 1, characterId: 1, endingId: 1, endingName: 1,
                endingAwards: 1, at: 1, ...rewardProjection,
            })
            .sort({ at: -1 })
            .toArray(),
    ]);

    const completions = new Map<string, Completion>();
    const add = (completion: Completion) => {
        const key = JSON.stringify([completion.storyId, completion.characterId]);
        if (!completions.has(key)) completions.set(key, completion);
    };
    for (const completion of archived) add(completion);
    for (const character of characters) {
        const completion = characterCompletion(character);
        if (completion) add(completion);
    }
    for (const chronicle of chronicles) {
        add({
            storyId: chronicle.storyId,
            characterId: chronicle.characterId,
            endingId: chronicle.endingId || JSON.stringify([chronicle.endingName]),
            endingName: chronicle.endingName || chronicle.endingId || 'A finished story',
            at: chronicle.at,
            awards: chronicle.endingAwards ?? (chronicle.storyId === LEGACY_WINTERSTRIKE
                ? legacyRewardLevels(chronicle.qualities) : undefined),
        });
    }

    return [...completions.values()];
}

function addAwards(total: EndingAwards, awards: EndingAwards, allowed?: Record<string, string>): void {
    for (const [id, amount] of Object.entries(awards)) {
        if (allowed && !Object.hasOwn(allowed, id)) continue;
        if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) continue;
        total[id] = (total[id] ?? 0) + amount;
    }
}

/** Hydrate configured read scopes from the same deduplicated ending records as the dashboard. */
export async function withAccountState(world: WorldConfig, storyId: string, userId?: string | null): Promise<WorldConfig> {
    const allowed = world.settings.accountQualities;
    if (!allowed || !Object.keys(allowed).length) return world;
    const accountState: EndingAwards = Object.assign(Object.create(null), Object.fromEntries(Object.keys(allowed).map(id => [id, 0])));
    if (userId && userId !== 'guest') {
        const db = (await clientPromise).db(process.env.MONGODB_DB_NAME || 'chronicle-hub-db');
        const completions = await getCompletions(db, userId, storyId);
        for (const completion of completions) {
            if (completion.awards) addAwards(accountState, completion.awards, allowed);
        }
    }
    return { ...world, accountState };
}

export async function getAccountEndingHistory(db: Db, userId: string): Promise<AccountEndingHistory> {
    const completions = await getCompletions(db, userId);
    const storyIds = [...new Set(completions.map(completion => completion.storyId))];
    if (!storyIds.length) return { worlds: [] };
    const titles = await db.collection('worlds').find({ worldId: { $in: storyIds } })
        .project<{ worldId: string; title: string; settings?: { accountQualities?: Record<string, string> } }>({
            _id: 0, worldId: 1, title: 1, 'settings.accountQualities': 1,
        }).toArray();
    const worldsById = new Map(titles.map(world => [world.worldId, world]));
    const worlds = new Map<string, {
        title: string;
        awards?: EndingAwards;
        awardLabels?: Record<string, string>;
        endings: Map<string, { id: string; name: string; count: number }>;
    }>();
    for (const completion of completions.sort((a, b) => +new Date(b.at) - +new Date(a.at))) {
        const { storyId, endingId, endingName, awards } = completion;
        let world = worlds.get(storyId);
        if (!world) {
            const definition = worldsById.get(storyId);
            const awardLabels = definition?.settings?.accountQualities ?? (storyId === LEGACY_WINTERSTRIKE ? { gloom: 'Gloom', gleam: 'Gleam' } : undefined);
            world = {
                title: definition?.title || (storyId === LEGACY_WINTERSTRIKE ? 'Winterstrike' : storyId),
                awardLabels,
                awards: awardLabels && Object.assign(Object.create(null), Object.fromEntries(Object.keys(awardLabels).map(id => [id, 0]))),
                endings: new Map(),
            };
            worlds.set(storyId, world);
        }
        if (awards) addAwards(world.awards ??= Object.create(null) as EndingAwards, awards);
        const ending = world.endings.get(endingId);
        if (ending) ending.count += 1;
        else {
            const title = storyId === LEGACY_WINTERSTRIKE ? WINTERSTRIKE_ENDING_TITLES.get(endingId) : undefined;
            world.endings.set(endingId, { id: endingId, name: title ?? endingName, count: 1 });
        }
    }

    return {
        worlds: [...worlds].map(([storyId, world]) => ({
            storyId, title: world.title, awards: world.awards, awardLabels: world.awardLabels, endings: [...world.endings.values()],
        })),
    };
}
