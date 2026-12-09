import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';
import { getWorldRequestScope } from '@/engine/privateWorldRequest';
import { canPreviewEvent, isPreviewPlayerRequest, isPreviewToken, previewCookieName, previewDigest, type WorldPreview } from '@/engine/worldPreview';


export async function proxy(req: NextRequest) {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    const { pathname } = req.nextUrl;
    let scope;
    try {
        scope = await getWorldRequestScope(req);
    } catch {
        return NextResponse.json({ error: 'Invalid world request' }, { status: 400 });
    }

    if (scope.worldIds.length) {
        const { default: clientPromise } = await import('@/engine/database');
        const client = await clientPromise;
        const db = client.db(process.env.MONGODB_DB_NAME || 'chronicle-hub-db');
        const protectedWorlds = await db.collection('worlds').find(
            { worldId: { $in: scope.worldIds }, ownerOnlyPlaytest: true },
            { projection: { ownerId: 1, worldId: 1, published: 1, 'settings.publicationStatus': 1 } },
        ).toArray();
        if (protectedWorlds.length) {
            const allowed = protectedWorlds.every(world => world.ownerId != null && token?.id === String(world.ownerId));
            const [world] = protectedWorlds;
            const preview = req.nextUrl.searchParams.get('preview');
            const redeem = scope.page && req.method === 'GET'
                && pathname === `/play/${encodeURIComponent(world.worldId)}`
                && req.nextUrl.searchParams.getAll('preview').length === 1;
            if (scope.worldIds.length === 1 && world.ownerId != null && world.published === false
                && world.settings?.publicationStatus === 'private' && (redeem || (!allowed && isPreviewPlayerRequest(req)))) {
                const cookie = previewCookieName(world.worldId);
                const credential = redeem ? preview : req.cookies.get(cookie)?.value;
                if (isPreviewToken(credential)) {
                    const grant = await db.collection<WorldPreview>('worldPreviews').findOne({
                        _id: world.worldId, worldRecordId: String(world._id), ownerId: String(world.ownerId), digest: previewDigest(credential),
                        expiresAt: { $gt: new Date() },
                    });
                    if (grant && await canPreviewEvent(req, world.worldId)) {
                        const response = redeem ? NextResponse.redirect(new URL(pathname, req.url)) : NextResponse.next();
                        if (redeem) response.cookies.set(cookie, credential, {
                            httpOnly: true,
                            secure: req.nextUrl.protocol === 'https:' || process.env.NEXTAUTH_URL?.startsWith('https://'),
                            sameSite: 'lax', path: '/', expires: grant.expiresAt,
                        });
                        response.headers.set('Cache-Control', 'private, no-store');
                        response.headers.set('Referrer-Policy', 'no-referrer');
                        return response;
                    }
                }
                if (redeem && !allowed) return new NextResponse('This preview link is invalid or has expired.', {
                    status: 404, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
                });
            }
            if (!allowed && scope.page && !token) {
                const login = new URL('/login', req.url);
                login.searchParams.set('callbackUrl', req.nextUrl.pathname + req.nextUrl.search);
                return NextResponse.redirect(login);
            }
            const response = allowed
                ? NextResponse.next()
                : NextResponse.json({ error: 'World not found' }, { status: 404 });
            response.headers.set('Cache-Control', 'private, no-store');
            return response;
        }
    }
    if (
        pathname === '/' || 
        pathname.startsWith('/api/worlds') || 
        pathname.startsWith('/docs') || 
        pathname.startsWith('/api/register') || 
        pathname.startsWith('/api/auth') ||     
        pathname === '/login' || 
        pathname === '/register' ||
        pathname === '/verify-email' || 
        pathname === '/forgot-password' || 
        pathname === '/reset-password' ||  
        pathname.startsWith('/_next') || 
        pathname.startsWith('/images') || 
        pathname.startsWith('/uploads') ||
        pathname.startsWith('/api/world-art/') ||
        pathname.startsWith('/themes') ||
        pathname === '/favicon.ico' ||
        pathname === '/logo-w.svg' ||
        pathname === '/logo.svg' ||

        pathname.startsWith('/playground/ligature')  ||
        pathname.startsWith('/sounds') ||
        pathname.startsWith('/api/strudel-samples') ||
        pathname.startsWith('/strudel-samples') ||

        pathname.startsWith('/play') ||
        pathname.startsWith('/api/character/create') ||
        pathname.startsWith('/api/character/migrate-guest') ||

        pathname.startsWith('/api/resolve') ||
        pathname.startsWith('/api/storylet') ||
        pathname.startsWith('/api/social') ||
        pathname.startsWith('/api/character/equip') ||
        pathname.startsWith('/api/deck') ||
        pathname.startsWith('/api/market') ||
        pathname.startsWith('/api/travel') ||

        pathname.startsWith('/revival') || 

        pathname.startsWith('/create') || 
        pathname.startsWith('/api/admin/') || 
        pathname.startsWith('/api/admin/assets/usage')
    ) {
        if (token && (
            pathname === '/login' || 
            pathname === '/register' || 
            pathname === '/forgot-password' || 
            pathname === '/reset-password'
        )) {
            return NextResponse.redirect(new URL('/', req.url));
        }
        return NextResponse.next();
    }
    if (!token) {
        const loginUrl = new URL('/login', req.url);
        return NextResponse.redirect(loginUrl);
    }
    
    return NextResponse.next();
}

export const config = {
    matcher: ['/((?!static|favicon.ico).*)'],
};
