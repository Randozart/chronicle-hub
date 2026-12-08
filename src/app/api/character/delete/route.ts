import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import clientPromise from '@/engine/database';
import { archiveCharacterEnding } from '@/engine/endingHistory';
import type { CharacterDocument } from '@/engine/models';
import { authOptions } from '@/lib/auth';

export async function DELETE(request: NextRequest) {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as { id?: string } | undefined)?.id;
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { storyId, characterId } = await request.json();
    const ids = Array.isArray(characterId) ? characterId : [characterId];
    if (typeof storyId !== 'string' || !storyId || !ids.length || ids.some(id => typeof id !== 'string' || !id)) {
        return NextResponse.json({ error: 'Invalid story or character ID' }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB_NAME || 'chronicle-hub-db');
    const characters = db.collection<CharacterDocument>('characters');

    let deletedCount = 0;
    for (const id of new Set<string>(ids)) {
        const scope = { userId, storyId, characterId: id };
        // If the character finishes concurrently, this delete skips the record.
        const active = await characters.deleteOne({ ...scope, ended: { $not: { $type: 'object' } } });
        if (active.deletedCount) {
            deletedCount += active.deletedCount;
            continue;
        }
        const finished = await characters.findOne({ ...scope, ended: { $type: 'object' } });
        if (!finished) continue;

        await archiveCharacterEnding(db, userId, finished);
        const result = await characters.deleteOne({ ...scope, _id: finished._id });
        deletedCount += result.deletedCount;
    }

    if (deletedCount) return NextResponse.json({ success: true, deletedCount });
    return NextResponse.json({ error: 'Character(s) not found' }, { status: 404 });
}
