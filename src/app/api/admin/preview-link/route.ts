import clientPromise from '@/engine/database';
import { createPreviewToken, previewDigest, previewLifetimeSeconds, type WorldPreview } from '@/engine/worldPreview';
import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';

async function getOwnerDraft(request: NextRequest) {
    const worldId = request.nextUrl.searchParams.get('storyId');
    const session = await getServerSession(authOptions);
    const ownerId = (session?.user as { id?: string } | undefined)?.id;
    if (!worldId || !ownerId) return null;
    const db = (await clientPromise).db(process.env.MONGODB_DB_NAME || 'chronicle-hub-db');
    const world = await db.collection('worlds').findOne({
        worldId,
        ownerId,
        ownerOnlyPlaytest: true,
        published: false,
        'settings.publicationStatus': 'private',
    }, { projection: { _id: 1 } });
    if (!world) return null;
    return { filter: { _id: worldId, ownerId, worldRecordId: String(world._id) }, previews: db.collection<WorldPreview>('worldPreviews') };
}

export async function GET(request: NextRequest) {
    const draft = await getOwnerDraft(request);
    if (!draft) return NextResponse.json({ error: 'Preview links require an owner-only private world.' }, { status: 404 });
    const preview = await draft.previews.findOne({ ...draft.filter, expiresAt: { $gt: new Date() } });
    return NextResponse.json({ expiresAt: preview?.expiresAt ?? null }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
    if (request.headers.get('Content-Type') !== 'application/json') {
        return NextResponse.json({ error: 'Use application/json to create a preview link.' }, { status: 415 });
    }
    const draft = await getOwnerDraft(request);
    if (!draft) return NextResponse.json({ error: 'Preview links require an owner-only private world.' }, { status: 404 });
    const token = createPreviewToken();
    const expiresAt = new Date(Date.now() + previewLifetimeSeconds * 1000);
    const { _id: worldId, ...identity } = draft.filter;
    await draft.previews.updateOne({ _id: worldId }, {
        $set: { ...identity, digest: previewDigest(token), expiresAt },
    }, { upsert: true });
    const query = new URLSearchParams({ preview: token });
    return NextResponse.json({ path: `/play/${encodeURIComponent(worldId)}?${query}`, expiresAt },
        { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function DELETE(request: NextRequest) {
    const draft = await getOwnerDraft(request);
    if (!draft) return NextResponse.json({ error: 'Preview links require an owner-only private world.' }, { status: 404 });
    await draft.previews.deleteOne(draft.filter);
    return new NextResponse(null, { status: 204 });
}
