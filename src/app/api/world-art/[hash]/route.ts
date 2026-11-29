import clientPromise from '@/engine/database';
import type { WorldArt } from '@/engine/portableWorld';

export async function GET(_request: Request, { params }: { params: Promise<{ hash: string }> }) {
    const { hash } = await params;
    if (!/^[a-f0-9]{64}$/.test(hash)) return new Response(null, { status: 404 });

    const db = (await clientPromise).db(process.env.MONGODB_DB_NAME || 'chronicle-hub-db');
    const asset = await db.collection<WorldArt>('worldArt').findOne({ _id: hash });
    if (!asset) return new Response(null, { status: 404 });
    return new Response(asset.svg, {
        headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
            'Cache-Control': 'public, max-age=31536000, immutable',
        },
    });
}
