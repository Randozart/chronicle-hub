import type { NextRequest } from 'next/server';

const worldPlayActions = /^\/api\/(?:resolve|travel|refactor|deck\/(?:draw|regen)|market\/transact|social\/respond|character\/(?:create|migrate-guest|equip|delete|check-events|acknowledge-event))\/?$/;

export type WorldRequestScope = { page: boolean; worldIds: string[] };

/** Identify a world before rendering pages or serving world-scoped API data. */
export async function getWorldRequestScope(req: NextRequest): Promise<WorldRequestScope> {
    const { pathname, searchParams } = req.nextUrl;
    const page = pathname.match(/^\/(?:play|create)\/([^/]+)/);
    if (page) return { page: true, worldIds: [decodeURIComponent(page[1])] };
    if (!pathname.startsWith('/api/')) return { page: false, worldIds: [] };

    const worldIds = [...searchParams.getAll('storyId'), ...searchParams.getAll('worldId')];
    if (req.method !== 'GET' && req.method !== 'HEAD' && worldPlayActions.test(pathname)) {
        const body: unknown = await req.clone().json();
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid world request');
        for (const key of ['storyId', 'worldId'] as const) {
            if (!(key in body)) continue;
            const id = (body as Record<string, unknown>)[key];
            if (typeof id !== 'string') throw new Error('Invalid world identifier');
            worldIds.push(id);
        }
    }
    return { page: false, worldIds: [...new Set(worldIds.filter(Boolean))] };
}
