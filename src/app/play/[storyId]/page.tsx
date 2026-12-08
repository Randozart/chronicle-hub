import { withAccountState } from '@/engine/endingHistory';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getContent, getAutofireStorylets, getStorylets } from '@/engine/contentCache';
import { checkLivingStories, getCharacter, getCharactersList, saveCharacterState } from '@/engine/characterService';
import { getWorldState } from '@/engine/worldService';
import { Storylet, Opportunity, LocationDefinition, CharacterDocument } from '@/engine/models'; 
import GameHub from '@/components/GameHub';
import { regenerateAllDecks } from '@/engine/deckService';
import { DeckState, getDeckStates } from '@/engine/deckLogic';
import { isExpiredHeldEvent } from '@/engine/opportunityEligibility';
import { GameEngine } from '@/engine/gameEngine';

function serialize<T>(data: T): T {
    if (data === undefined) return null as unknown as T;
    return JSON.parse(JSON.stringify(data));
}

type Props = {
    params: Promise<{ storyId: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function PlayPage({ params, searchParams }: Props) {
    const session = await getServerSession(authOptions);
    const userId = session?.user ? (session.user as any).id : null;

    const resolvedParams = await params;
    const resolvedSearchParams = await searchParams;
    const isPlaytest = resolvedSearchParams.playtest === 'true'; 
    const storyId = resolvedParams.storyId;
    
    const gameData = await withAccountState(await getContent(storyId, isPlaytest), storyId, userId);
    if (!gameData) return <div>Story not found.</div>;

    const allContent = await getStorylets(storyId, isPlaytest, isPlaytest);

    const availableCharacters = userId ? await getCharactersList(userId, storyId) : [];
    
    let character: CharacterDocument | null = null;
    
    let initialLocation: LocationDefinition | null = null;
    let initialHand: Opportunity[] = [];
     let activeEvent: Storylet | Opportunity | null = null;
    let deckStates: Record<string, DeckState> = {};

    // Only load a character if the ID is explicitly provided in the URL.
    // Otherwise, default to null so GameHub renders the CharacterLobby.
    const charIdToLoad = typeof resolvedSearchParams.char === 'string' ? resolvedSearchParams.char : undefined;
    
    if (userId && charIdToLoad) {
        character = await getCharacter(userId, storyId, charIdToLoad);
    }

    if (!character && !initialLocation && gameData.settings.startLocation) {
        initialLocation = gameData.locations[gameData.settings.startLocation] || null;
    }

    const worldState = await getWorldState(storyId);

    if (character) {
        character = regenerateAllDecks(character, gameData);
        character = await checkLivingStories(character, gameData.accountState);

        const locDef = gameData.locations[character.currentLocationId];
        initialLocation = locDef || null;

        const engine = new GameEngine(character.qualities, {
            ...gameData,
            qualities: { ...gameData.qualities, ...character.dynamicQualities },
        }, character.equipment, worldState);

        const autofires = await getAutofireStorylets(storyId, isPlaytest, isPlaytest);
        if (character.currentStoryletId) {
            const event = autofires.find(s => s.id === character?.currentStoryletId)
                || allContent.find(s => s.id === character?.currentStoryletId);
            if (event && !isExpiredHeldEvent(character, event, engine)) {
                activeEvent = event;
            } else {
                character.currentStoryletId = '';
            }
        }

        if (!activeEvent) {
            const eligible = autofires.filter(s => {
                const loc = (s as any).location;
                if (loc) {
                    const locs = (loc as string).split(',').map((l: string) => l.trim()).filter(Boolean);
                    if (!locs.includes(character!.currentLocationId)) return false;
                }
                return engine.evaluateCondition(s.autofire_if || "false");
            });

            if (eligible.length > 0) {
                eligible.sort((a, b) => {
                    const pA = a.urgency === 'Must' ? 3 : (a.urgency === 'High' ? 2 : 1);
                    const pB = b.urgency === 'Must' ? 3 : (b.urgency === 'High' ? 2 : 1);
                    return pB - pA;
                });
                
                activeEvent = eligible[0];
            }
        }

        if (character.opportunityHands) {
            const allCardIds = Object.values(character.opportunityHands).flat();

            initialHand = allCardIds.map(id => {
                const def = allContent.find(s => s.id === id);
                return def as Opportunity;
            }).filter((item): item is Opportunity => !!item);
        }

        await saveCharacterState(character);
        deckStates = getDeckStates(character, gameData, allContent);
    }

    const mergedQualityDefs = {
        ...gameData.qualities,
        ...(character?.dynamicQualities || {}) 
    };

    const safeCharacter = serialize(character);
    const safeLocation = serialize(initialLocation);
    const safeHand = serialize(initialHand);
    const safeActiveEvent = serialize(activeEvent);
    
    const storyletMap = allContent
        .filter((s: any) => !('deck' in s))  // Only items WITHOUT deck property (actual storylets)
        .reduce((acc: any, s: Storylet | Opportunity) => { acc[s.id] = s; return acc; }, {});
    const opportunityMap = allContent
        .filter((s: any) => 'deck' in s)  // Only items WITH deck property (opportunities/cards)
        .reduce((acc: any, s: Storylet | Opportunity) => { acc[s.id] = s; return acc; }, {});

    const safeAvailableChars = serialize(availableCharacters);

    return (
        <GameHub 
            storyId={storyId}
            initialCharacter={safeCharacter}
            initialLocation={safeLocation}
            initialHand={safeHand}
            availableCharacters={safeAvailableChars}
            
            qualityDefs={serialize(mergedQualityDefs)} 
            
            storyletDefs={storyletMap}
            opportunityDefs={opportunityMap}
            deckDefs={serialize(gameData.decks)}
            deckStates={deckStates}
            
            settings={serialize(gameData.settings)}
            locations={serialize(gameData.locations)}
            regions={serialize(gameData.regions)}
            locationStorylets={serialize(allContent.filter((s: any) => 'location' in s && s.location))} 
            
            imageLibrary={serialize(gameData.images)}
            categories={serialize(gameData.categories || {})}
            markets={serialize(gameData.markets)}
            worldState={serialize(worldState)}
            accountState={gameData.accountState && serialize(gameData.accountState)}
            instruments={serialize(gameData.instruments)}
            musicTracks={serialize(gameData.music)}
            
            activeEvent={safeActiveEvent}
            isPlaytesting={isPlaytest}
            isGuest={!userId}
            isMenu={resolvedSearchParams.menu === 'true'}

        />
    );
}