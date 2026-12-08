import { getWorldState } from '@/engine/worldService';
import { withAccountState } from '@/engine/endingHistory';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getCharacter, saveCharacterState, saveCharacterStateIfUnchanged, regenerateActions } from '@/engine/characterService';
import { getContent, getStorylets } from '@/engine/contentCache';
import { applyDeckDraw, canAutoPlayDrawnCard, getDeckDrawMode, inspectDeckDraw } from '@/engine/deckService';
import { GameEngine } from '@/engine/gameEngine';
import { CharacterDocument, Opportunity } from '@/engine/models';
async function handResponse(
    character: CharacterDocument,
    storyId: string,
    deckId: string,
    extra: Record<string, unknown>,
) {
    const handIds: string[] = character.opportunityHands?.[deckId] || [];
    const allEvents = await getStorylets(storyId);
    const hand = handIds
        .map(id => allEvents.find((event: { id: string }) => event.id === id))
        .filter(Boolean);
    const lastAutoPlayed = character.lastDrawAutoPlayedCardId;
    // On retry, do not reopen an auto-play card the player has already left or resolved.
    const autoPlayedCardId = lastAutoPlayed &&
        character.currentStoryletId === lastAutoPlayed && handIds.includes(lastAutoPlayed)
        ? lastAutoPlayed : null;
    return NextResponse.json({
        success: true,
        hand,
        newQualities: character.qualities,
        newCharges: character.deckCharges,
        lastDeckUpdate: character.lastDeckUpdate,
        currentStoryletId: character.currentStoryletId || null,
        autoPlayedCardId,
        drawVersion: character.drawVersion,
        lastDrawRequestId: character.lastDrawRequestId,
        ...extra,
    });
}

export async function POST(request: NextRequest) {
    const session = await getServerSession(authOptions);
    const userId = session?.user ? (session.user as any).id : 'guest';
    
    const { storyId, characterId, deckId, guestState, requestId } = await request.json(); 

    try {
        const gameData = await withAccountState({ ...await getContent(storyId), worldState: await getWorldState(storyId) }, storyId, userId);
        let character = null;
        
        if (userId === 'guest' && guestState) {
            character = guestState;
        } else {
            character = await getCharacter(userId, storyId, characterId);
        }

        if (!character) {
            return NextResponse.json({ error: 'Character not found' }, { status: 404 });
        }
        if (character.ended) {
            return NextResponse.json({ error: 'Your part in this is done.', ended: true }, { status: 403 });
        }
        let targetDeckId = deckId;
        if (!targetDeckId) {
            const location = gameData.locations[character.currentLocationId];
            if (location && location.deck) {
                targetDeckId = location.deck.split(',')[0].trim();
            }
        }

        if (!targetDeckId || !gameData.decks[targetDeckId]) {
            return NextResponse.json({ message: 'No valid deck found.' }, { status: 400 });
        }

        const deckDef = gameData.decks[targetDeckId];
        const drawMode = getDeckDrawMode(deckDef);

        // A retried request with the same id must not charge or deal twice.
        if (requestId && character.lastDrawRequestId === requestId) {
            return handResponse(character, storyId, targetDeckId, {
                replayed: true,
                drawnCardIds: [],
                drawMode,
            });
        }

        const expectedDrawVersion = character.drawVersion;

        if (gameData.settings.deckDrawCostsAction !== false && gameData.settings.useActionEconomy) {
            character = await regenerateActions(character);
            if (!character) throw new Error("Character load failed after regenerating actions.");

            const engine = new GameEngine(character.qualities, gameData, character.equipment);
            const actionQid = gameData.settings.actionId.replace('$', '');
            const actionsBefore = engine.getEffectiveLevel(actionQid);
            
            const costExpr = deckDef.draw_cost || gameData.settings.defaultDrawCost || "1";
            const costVal = parseInt(engine.evaluateText(`{${costExpr}}`), 10) || 1;

            if (actionsBefore < costVal) {
                return NextResponse.json({ message: 'Not enough actions.' }, { status: 400 });
            }
            
            engine.applyEffects(`$${actionQid} -= ${costVal}`);
            character.qualities = engine.getQualities();
        }

        const plan = await inspectDeckDraw(character, targetDeckId, gameData);
        if (plan.openSlots <= 0) {
            return NextResponse.json({ message: 'Hand is full.' }, { status: 400 });
        }
        if (plan.candidates.length === 0) {
            return NextResponse.json({ message: 'No eligible cards available in this deck.' }, { status: 400 });
        }

        const count = drawMode === 'fill_hand'
            ? Math.min(plan.openSlots, plan.candidates.length)
            : 1;
        const { character: drawnCharacter, drawnCards } = applyDeckDraw(plan, count);
        character = drawnCharacter;

        // Preserve the existing one-card auto-play semantics. With a deal, the
        // first qualifying card opens; the rest remain in the hand.
        const autoPlayed = drawnCards.find(card => canAutoPlayDrawnCard(drawnCharacter, gameData, card));
        if (autoPlayed) character.currentStoryletId = autoPlayed.id;
        character.lastDrawAutoPlayedCardId = autoPlayed?.id ?? null;
        character.lastDrawRequestId = requestId || '';
        character.drawVersion = (expectedDrawVersion ?? 0) + 1;

        if (userId !== 'guest') {
            const saved = await saveCharacterStateIfUnchanged(character, expectedDrawVersion);
            if (!saved) {
                return NextResponse.json(
                    { message: 'Another draw was saved first. Refresh and try again.' },
                    { status: 409 },
                );
            }
        }

        return handResponse(character, storyId, targetDeckId, {
            replayed: false,
            drawnCardIds: drawnCards.map(card => card.id),
            drawMode,
        });

    } catch (e: any) {
        return NextResponse.json({ message: e.message || "Failed to draw card" }, { status: 500 });
    }
}


export async function DELETE(request: NextRequest) {
    const session = await getServerSession(authOptions);

    const userId = session?.user ? (session.user as any).id : 'guest';
    const { storyId, characterId, cardId, deckId, guestState } = await request.json();
    
    try {
        
        let character = null;
        if (userId === 'guest' && guestState) {
            character = guestState;
        } else {
            character = await getCharacter(userId, storyId, characterId);
        }

        if (character.ended) {
            return NextResponse.json({ error: 'Your part in this is done.', ended: true }, { status: 403 });
        }

        if (!character.opportunityHands?.[deckId]) {
            return NextResponse.json({ error: 'Deck not found on character' }, { status: 404 });
        }

        // Discard-lock: the UI hides the button for can_discard === false cards
        // (OpportunityHand), but client gating alone is API-abuse class — enforce
        // here too. Locked hands are the world's pacing valve: play, don't shed.
        const allContent = await getStorylets(storyId);
        const cardDef = allContent.find((c: { id: string }) => c.id === cardId) as Opportunity | undefined;
        if (cardDef && cardDef.can_discard === false) {
            return NextResponse.json({ error: "This card won't leave your hand. Play it." }, { status: 403 });
        }

        character.opportunityHands[deckId] = character.opportunityHands[deckId].filter((id: any) => id !== cardId);
        
        if (userId !== 'guest') {
            await saveCharacterState(character);
        }
        
        const handIds = character.opportunityHands[deckId] || [];
        const allEvents = await getStorylets(storyId);
        const handDefinitions = handIds.map((id: string) => allEvents.find(e => e.id === id)).filter(Boolean);
        
        return NextResponse.json({ success: true, hand: handDefinitions });
    } catch (e: any) {
        return NextResponse.json({ message: "Failed to discard card" }, { status: 500 });
    }
}
