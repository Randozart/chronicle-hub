import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import clientPromise from '@/engine/database';
import { verifyWorldAccess } from '@/engine/accessControl';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import type { ClientSession, Collection } from 'mongodb';
import sanitizeHtml from 'sanitize-html';
import { portableArtSchema, preparePortableArt, type WorldArt } from '@/engine/portableWorld';

const DB_NAME = process.env.MONGODB_DB_NAME || 'chronicle-hub-db';

// ZOD SCHEMAS

const idString = z.string().min(1);

// 1. Qualities
const qualitySchema = z.object({
    id: idString,
    type: z.enum(['P', 'C', 'I', 'S', 'E', 'T']),
    name: z.string().optional(),
    description: z.string().optional(),
    category: z.string().optional(),
    image: z.string().optional(),
    max: z.string().optional(),
    min: z.string().optional(),
    folder: z.string().optional(),
    tags: z.array(z.string()).optional()
}).catchall(z.any());

// 2. Character Creation Rules
const charCreateRuleSchema = z.object({
    type: z.enum(['string', 'static', 'label_select', 'image_select', 'labeled_image_select', 'header']),
    rule: z.string(), // Can be empty string
    visible: z.boolean().optional(),
    readOnly: z.boolean().optional(),
    visible_if: z.string().optional(),
    ordering: z.number().optional()
}).catchall(z.any());

// 3. Markets
const listingSchema = z.object({
    id: z.string(),
    qualityId: z.string(),
    price: z.string(),
    currencyId: z.string().optional(),
    visible_if: z.string().optional()
}).catchall(z.any());

const stallSchema = z.object({
    id: z.string(),
    name: z.string(),
    mode: z.enum(['buy', 'sell']),
    listings: z.array(listingSchema)
}).catchall(z.any());

const marketSchema = z.object({
    id: idString,
    name: z.string(),
    defaultCurrencyId: z.string().optional(),
    stalls: z.array(stallSchema).optional()
}).catchall(z.any());

// 4. Settings
const settingsSchema = z.object({
    useActionEconomy: z.boolean().optional(),
    maxActions: z.union([z.string(), z.number()]).optional(),
    actionId: z.string().optional(),
    publicationStatus: z.enum(['private', 'in_progress', 'published']).optional(),
    deletionScheduledAt: z.string().nullable().optional(),
    contentConfig: z.object({
        mature: z.boolean().optional(),
        erotica: z.boolean().optional(),
        triggers: z.boolean().optional()
    }).catchall(z.any()).optional()
}).catchall(z.any());

// 5. Audio
const instrumentSchema = z.object({
    id: idString,
    type: z.enum(['synth', 'sampler']),
    config: z.record(z.string(), z.any())
}).catchall(z.any());

const musicTrackSchema = z.object({
    id: idString,
    source: z.string(),
    config: z.record(z.string(), z.any()).optional()
}).catchall(z.any());

// MAIN SCHEMA
const contentSchema = z.object({
    qualities: z.record(z.string(), qualitySchema).optional(),
    locations: z.record(z.string(), z.any()).optional(),
    decks: z.record(z.string(), z.any()).optional(),
    regions: z.record(z.string(), z.any()).optional(),
    images: z.record(z.string(), z.any()).optional(),
    categories: z.record(z.string(), z.any()).optional(),
    
    // Explicit validation for complex objects
    markets: z.record(z.string(), marketSchema).optional(),
    
    char_create: z.record(z.string(), z.union([
        charCreateRuleSchema, 
        z.number(), 
        z.string(), 
        z.null()
    ])).optional(),

    instruments: z.record(z.string(), instrumentSchema).optional(),
    music: z.record(z.string(), musicTrackSchema).optional(),
    
}).catchall(z.any());

const importSchema = z.object({
    portableArt: portableArtSchema.optional(),
    metadata: z.object({
        version: z.string().optional(),
        sourceWorldId: z.string().optional()
    }).catchall(z.any()).optional(), 
    
    world: z.object({
        worldId: z.string().optional(),
        settings: settingsSchema,
        content: contentSchema
    }).catchall(z.any()),

    storylets: z.array(z.object({
        id: z.string(),
        name: z.string().optional(), 
        text: z.string().optional(),
    }).catchall(z.any())).optional(),

    opportunities: z.array(z.object({
        id: z.string(),
        deck: z.string().optional(),
    }).catchall(z.any())).optional()
});

// Sanitization Helpers
const cleanText = (text: string | undefined) => {
    if (!text) return "";
    return sanitizeHtml(text, {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'br', 'hr', 'span', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
        allowedAttributes: {
            ...sanitizeHtml.defaults.allowedAttributes,
            'img': ['src', 'alt', 'class', 'style'],
            'span': ['class', 'style', 'data-tooltip'],
            'div': ['class', 'style']
        },
        textFilter: (text) => text.length > 100000 ? text.substring(0, 100000) : text
    });
};

const cleanString = (str: string | undefined) => {
    if (!str) return "";
    return sanitizeHtml(str, { allowedTags: [] }).substring(0, 255);
};

type ImportEvent = {
    id: string;
    name?: string;
    text?: string;
    short?: string;
    [key: string]: unknown;
};

/** Replace a supplied event list, including an explicitly empty one. */
async function replaceWorldEvents(
    collection: Collection,
    entries: ImportEvent[] | undefined,
    worldId: string,
    preserveText: boolean,
    session: ClientSession,
): Promise<void> {
    if (entries === undefined) return;

    const batchSize = 500;
    for (let offset = 0; offset < entries.length; offset += batchSize) {
        const operations = entries.slice(offset, offset + batchSize).map(entry => {
            const event: ImportEvent = { ...entry, worldId };
            delete event._id;
            if (!preserveText) {
                if (event.name) event.name = cleanString(event.name);
                if (event.text) event.text = cleanText(event.text);
                if (event.short) event.short = cleanText(event.short);
            }

            return {
                updateOne: {
                    filter: { worldId, id: event.id },
                    update: { $set: event },
                    upsert: true,
                },
            };
        });
        await collection.bulkWrite(operations, { session });
    }

    await collection.deleteMany({ worldId, id: { $nin: entries.map(entry => entry.id) } }, { session });
}

// Route Handler
export async function POST(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const currentUserId = (session.user as { id?: string }).id;
        if (!currentUserId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const formData = await request.formData();
        const repairArtwork = formData.get('repairArtwork') === 'true';
        const file = formData.get('file') as File;
        const targetStoryId = formData.get('storyId') as string;
        
        if (!(file instanceof File) || typeof targetStoryId !== 'string' || !targetStoryId) {
            return NextResponse.json({ error: 'Missing file or storyId' }, { status: 400 });
        }

        if (!await verifyWorldAccess(targetStoryId, 'owner')) {
            return NextResponse.json({ error: 'Forbidden: Only Owners can import data.' }, { status: 403 });
        }

        if (file.size > 20 * 1024 * 1024) {
             return NextResponse.json({ error: 'File size exceeds 20MB limit.' }, { status: 413 });
        }

        const fileContent = await file.text();
        let rawData;
        try {
            rawData = JSON.parse(fileContent);
        } catch {
            return NextResponse.json({ error: 'Invalid JSON format' }, { status: 400 });
        }

        const result = importSchema.safeParse(rawData);
        if (!result.success) {
            console.error("Zod Validation Error:", result.error);
            // Return first error for clarity
            const firstIssue = result.error.issues[0];
            const path = firstIssue.path.join('.');
            return NextResponse.json({ error: `Invalid Schema at '${path}': ${firstIssue.message}` }, { status: 400 });
        }
        
        const data = result.data;
        if (repairArtwork && !data.portableArt) {
            return NextResponse.json({ error: 'Artwork repair requires a portable JSON package.' }, { status: 400 });
        }
        let portable: ReturnType<typeof preparePortableArt> | undefined;
        try {
            if (data.portableArt) portable = preparePortableArt(data.portableArt, data.world.content.images, repairArtwork);
        } catch (error) {
            return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid portable artwork' }, { status: 400 });
        }
        if (portable) {
            for (const entries of [data.storylets, data.opportunities]) {
                const ids = entries?.map(entry => entry.id) ?? [];
                if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
                    return NextResponse.json({ error: 'Duplicate or empty storylet or card ID.' }, { status: 400 });
                }
            }
        }

        const client = await clientPromise;
        const db = client.db(DB_NAME);
        const worlds = db.collection('worlds');
        if (repairArtwork && portable) {
            const target = await worlds.findOne({ worldId: targetStoryId });
            if (!target || target.ownerId !== currentUserId) {
                return NextResponse.json({ error: 'Import requires the target world owner.' }, { status: 403 });
            }
            if (portable.assets.length) {
                await db.collection<WorldArt>('worldArt').bulkWrite(portable.assets.map(asset => ({
                    updateOne: { filter: { _id: asset._id }, update: { $setOnInsert: asset }, upsert: true },
                })));
            }
            const existing = z.record(z.string(), z.object({ url: z.string() }).passthrough())
                .parse(target.content?.images ?? {});
            let repaired = 0;
            const images = Object.fromEntries(Object.entries(existing).map(([id, image]) => {
                const replacement = portable.repairImageUrl(id, image.url);
                if (replacement === image.url) return [id, image];
                repaired++;
                return [id, { ...image, url: replacement }];
            }));
            const sourceCover = data.world.settings.coverImage ?? data.world.coverImage;
            const coverImage = portable.repairCoverUrl(data.world.coverImage ?? sourceCover, target.coverImage);
            const settingsCover = portable.repairCoverUrl(sourceCover, target.settings?.coverImage);
            if (repaired || coverImage !== target.coverImage || settingsCover !== target.settings?.coverImage) {
                const update = await worlds.updateOne(
                    {
                        _id: target._id,
                        ownerId: currentUserId,
                        'content.images': target.content?.images,
                        coverImage: target.coverImage ?? null,
                        'settings.coverImage': target.settings?.coverImage ?? null,
                    },
                    { $set: {
                        'content.images': images,
                        ...(coverImage !== target.coverImage ? { coverImage } : {}),
                        ...(settingsCover !== target.settings?.coverImage ? { 'settings.coverImage': settingsCover } : {}),
                    } },
                );
                if (update.matchedCount !== 1) {
                    return NextResponse.json({ error: 'Artwork changed during repair. Refresh and try again.' }, { status: 409 });
                }
                revalidateTag(`world-${targetStoryId}`, { expire: 0 });
            }
            return NextResponse.json({ success: true, message: `Repaired ${repaired} image references.` });
        }

        const transaction = client.startSession();
        const safeWorldData = { ...data.world };
        delete safeWorldData.worldId;
        delete safeWorldData._id;
        delete safeWorldData.ownerId;
        delete safeWorldData.collaborators;

        try {
            const rejection = await transaction.withTransaction(async () => {
                const target = await worlds.findOne({ worldId: targetStoryId }, { session: transaction });
                if (!target || target.ownerId !== currentUserId) {
                    return NextResponse.json({ error: 'Import requires the target world owner.' }, { status: 403 });
                }

                if (portable) {
                    if (target.published || target.settings?.publicationStatus !== 'private') {
                        return NextResponse.json({ error: 'Set the target world to private before importing a portable package.' }, { status: 409 });
                    }
                    if (portable.assets.length) {
                        await db.collection<WorldArt>('worldArt').bulkWrite(portable.assets.map(asset => ({
                            updateOne: { filter: { _id: asset._id }, update: { $setOnInsert: asset }, upsert: true },
                        })), { session: transaction });
                    }
                }

                const worldUpdate = portable ? {
                    title: safeWorldData.title ?? target.title,
                    summary: safeWorldData.summary ?? '',
                    tags: safeWorldData.tags ?? [],
                    coverImage: portable.replaceUrl(safeWorldData.coverImage ?? safeWorldData.settings.coverImage ?? null),
                    settings: {
                        ...safeWorldData.settings,
                        coverImage: portable.replaceUrl(safeWorldData.settings.coverImage ?? null),
                        publicationStatus: 'private',
                        isPublished: false,
                        deletionScheduledAt: target.settings?.deletionScheduledAt ?? null,
                    },
                    content: { ...safeWorldData.content, images: portable.images },
                } : { ...safeWorldData, worldId: targetStoryId };

                const preserveText = portable !== undefined;
                await replaceWorldEvents(db.collection('storylets'), data.storylets, targetStoryId, preserveText, transaction);
                await replaceWorldEvents(db.collection('opportunities'), data.opportunities, targetStoryId, preserveText, transaction);

                const update = await worlds.updateOne(
                    { _id: target._id, ownerId: currentUserId },
                    { $set: worldUpdate },
                    { session: transaction },
                );
                if (update.matchedCount !== 1) throw new Error('The target world changed during import.');
            });
            if (rejection) return rejection;
        } finally {
            await transaction.endSession();
        }

        // Invalidate cached world content so players/editors see imported data
        // immediately (matches updateWorldConfigItem / updateStoryletOrCard).
        revalidateTag(`world-${targetStoryId}`, { expire: 0 });
        revalidateTag(`storylets-${targetStoryId}`, { expire: 0 });

        return NextResponse.json({ 
            success: true, 
            message: `Imported successfully. Settings, ${data.storylets?.length || 0} storylets, and ${data.opportunities?.length || 0} cards updated.` 
        });

    } catch (error) {
        console.error('Import failed:', error);
        const message = error instanceof Error ? error.message : 'Unexpected import error';
        return NextResponse.json({ error: `Import failed: ${message}` }, { status: 500 });
    }
}