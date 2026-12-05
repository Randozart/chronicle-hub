import { NextRequest, NextResponse } from 'next/server';
import { verifyWorldAccess } from '@/engine/accessControl';
import { buildInitialCharacterState } from '@/engine/characterService';
import { getWorldConfig } from '@/engine/worldService';

/** Returns fixed starting values without creating a character or evaluating opening storylets. */
export async function GET(request: NextRequest) {
    const storyId = request.nextUrl.searchParams.get('storyId');
    if (!storyId || !await verifyWorldAccess(storyId, 'writer')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const world = await getWorldConfig(storyId);
    const fixedRules = Object.entries(world.char_create).filter(([, rule]) =>
        rule && typeof rule.rule === 'string' &&
        (rule.type === 'static' || (rule.readOnly && rule.type !== 'header')) &&
        !/[{}$@]/.test(rule.rule)
    );
    const choices = Object.fromEntries(fixedRules.map(([key, rule]) => [key.replace(/^\$/, ''), rule.rule]));
    const { initialQualities } = buildInitialCharacterState(
        { ...world, char_create: Object.fromEntries(fixedRules), decks: {} },
        choices,
    );
    return NextResponse.json(initialQualities);
}
