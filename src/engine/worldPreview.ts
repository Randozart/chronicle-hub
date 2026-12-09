import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';

export const previewLifetimeSeconds = 7 * 24 * 60 * 60;

export interface WorldPreview {
    _id: string;
    worldRecordId: string;
    ownerId: string;
    digest: string;
    expiresAt: Date;
}

export function previewDigest(value: string) {
    return createHash('sha256').update(value).digest('hex');
}

export function createPreviewToken() {
    return randomBytes(32).toString('base64url');
}

export function previewCookieName(worldId: string) {
    return `world-preview-${previewDigest(worldId).slice(0, 24)}`;
}

export function isPreviewToken(token: string | undefined | null): token is string {
    return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** Match only routes used for ordinary guest play. Creator and playtest views require owner access. */
export function isPreviewPlayerRequest(req: NextRequest) {
    const { pathname, searchParams } = req.nextUrl;
    if (searchParams.has('playtest') || searchParams.has('preview')) return false;
    if (req.method === 'GET') {
        return /^\/play\/[^/]+(?:\/creation)?\/?$/.test(pathname)
            || /^\/api\/(?:storylet\/[^/]+|social\/candidates)\/?$/.test(pathname);
    }
    if (req.method === 'DELETE') return pathname === '/api/deck/draw';
    return req.method === 'POST'
        && /^\/api\/(?:resolve|travel|deck\/(?:draw|regen)|market\/transact|social\/respond|character\/(?:create|equip|acknowledge-event))\/?$/.test(pathname);
}

/** Match the same event visibility as the ordinary player view. */
export async function canPreviewEvent(req: NextRequest, worldId: string) {
    const { pathname } = req.nextUrl;
    const eventPath = pathname.match(/^\/api\/storylet\/([^/]+)\/?$/);
    if (!eventPath && pathname !== '/api/resolve' && pathname !== '/api/resolve/') return true;
    const eventId: unknown = eventPath ? decodeURIComponent(eventPath[1]) : (await req.clone().json()).storyletId;
    if (typeof eventId !== 'string') return false;
    const { getEvent } = await import('@/engine/worldService');
    const event = await getEvent(worldId, eventId);
    return !!event && ['published', 'review', 'maintenance'].includes(event.status || '');
}
