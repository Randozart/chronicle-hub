// src/engine/deckService.ts
import { CharacterDocument, DeckDefinition, WorldConfig, Opportunity, Storylet } from './models';
import { GameEngine } from './gameEngine';
import { processScheduledUpdates } from './characterService';
import { applyWorldUpdates, processAutoEquip } from './resolutionService';
import { openSlots, selectWeightedUnique } from './deckSelection';
const { getStorylets } = require('@/engine/contentCache');

export const checkDeckEligibility = (
    character: CharacterDocument,
    gameData: WorldConfig,
    allContent: (Storylet | Opportunity)[]
): Record<string, boolean> => {
    const eligibility: Record<string, boolean> = {};
    const engine = new GameEngine(character.qualities, gameData, character.equipment);
    if (character.dynamicQualities) {
        engine.dynamicQualities = { ...character.dynamicQualities };
        Object.assign(engine.worldContent.qualities, character.dynamicQualities);
    }
    const deckOps: Record<string, Opportunity[]> = {};

    allContent.forEach(c => {
        if ('deck' in c && c.deck) {
            if (!deckOps[c.deck]) deckOps[c.deck] = [];
            deckOps[c.deck].push(c as Opportunity);
        }
    });

    for (const deckId in gameData.decks) {
        let hand = character.opportunityHands?.[deckId] || [];

        // Filter out invalid transient cards from hand for accurate counting
        const validHand = hand.filter(cardId => {
            const opportunity = deckOps[deckId]?.find(op => op.id === cardId);
            if (!opportunity) {
                // Card definition not found, remove it
                return false;
            }

            // Check if card has keep_if_invalid flag
            if (opportunity.keep_if_invalid) {
                // Keep the card even if invalid
                return true;
            }

            // Check draw_condition for transient cards
            if (opportunity.draw_condition) {
                const isValid = engine.evaluateCondition(opportunity.draw_condition);
                if (!isValid) {
                    // Transient card with failed draw_condition, remove it
                    return false;
                }
            }

            // Card is valid or has no draw_condition
            return true;
        });

        if (validHand.length > 0) { eligibility[deckId] = true; continue; }

        const deckDef = gameData.decks[deckId];
        const deckSizeStr = engine.evaluateText(`{${deckDef.deck_size || '0'}}`);
        const deckSize = parseInt(deckSizeStr, 10) || 0;
        const currentCharges = character.deckCharges?.[deckId] ?? 0;

        if (deckSize > 0 && currentCharges <= 0) { eligibility[deckId] = false; continue; }

        const ops = deckOps[deckId] || [];
        eligibility[deckId] = ops.some(op => {
             if (validHand.includes(op.id)) return false;
             if (op.draw_condition) return engine.evaluateCondition(op.draw_condition);
             return true;
        });
    }
    return eligibility;
}

export const regenerateAllDecks = (
    character: CharacterDocument,
    gameData: WorldConfig
): CharacterDocument => {
    if (!gameData.decks) return character;
    
    for (const deckId in gameData.decks) {
        character = regenerateDeckCharges(character, gameData.decks[deckId], gameData);
    }
    return character;
};

export const regenerateDeckCharges = (
    character: CharacterDocument, 
    deckDef: DeckDefinition, 
    gameData: WorldConfig
): CharacterDocument => {
    
    if (!deckDef.timer) return character;

    const deckId = deckDef.id;
    const tempEngine = new GameEngine(character.qualities, gameData, character.equipment);
    
    const deckSizeStr = tempEngine.evaluateText(`{${deckDef.deck_size || '0'}}`);
    const deckSize = parseInt(deckSizeStr, 10); 
    
    if (isNaN(deckSize) || deckSize <= 0) return character;
    
    let timerValue = 0;
 
    let lastRefTime = character.lastDeckUpdate?.[deckId] ? new Date(character.lastDeckUpdate[deckId]) : new Date();

    if (deckDef.timer === 'sync_actions') {
        timerValue = Number(gameData.settings.regenIntervalInMinutes) || 10;
        
       
        if (!character.lastDeckUpdate?.[deckId] && character.lastActionTimestamp) {
            lastRefTime = new Date(character.lastActionTimestamp);
        }
    } else {
        const val = tempEngine.evaluateText(`{${deckDef.timer}}`);
        timerValue = parseInt(val, 10);
    }

    if (isNaN(timerValue) || timerValue <= 0) return character;

    if (!character.deckCharges) character.deckCharges = {};
    if (character.deckCharges[deckId] === undefined) character.deckCharges[deckId] = deckSize; 
    if (!character.lastDeckUpdate) character.lastDeckUpdate = {};

    const now = new Date();
    const msPassed = (now.getTime() - lastRefTime.getTime()) + 5000;
    const minutesPassed = msPassed / (1000 * 60);
    
    if (minutesPassed < 0) return character;

    const chargesEarned = Math.floor(minutesPassed / timerValue);

    if (chargesEarned > 0) {
        const currentCharges = character.deckCharges[deckId] ?? 0;
        
        if (currentCharges >= deckSize) return character;

        const newChargeTotal = Math.min(deckSize, currentCharges + chargesEarned);
        character.deckCharges[deckId] = newChargeTotal;
        
        if (newChargeTotal < deckSize) {
            const newTime = new Date(lastRefTime.getTime() + chargesEarned * timerValue * 60 * 1000);
            character.lastDeckUpdate[deckId] = newTime;
        } else {
             const newTime = new Date(lastRefTime.getTime() + chargesEarned * timerValue * 60 * 1000);
             character.lastDeckUpdate[deckId] = newTime;
        }
    }

    return character;
};

export type DeckDrawMode = 'single' | 'fill_hand';

const CARD_FREQUENCY_WEIGHTS: Record<string, number> = {
    "Always": 1000,
    "Frequent": 20,
    "Standard": 10,
    "Infrequent": 5,
    "Rare": 2,
};

/** Read the opt-in deal mode; legacy decks keep the one-card contract. */
export const getDeckDrawMode = (deckDef: DeckDefinition): DeckDrawMode =>
    deckDef.draw_mode === 'fill_hand' ? 'fill_hand' : 'single';

export interface DeckDrawPlan {
    character: CharacterDocument;
    gameData: WorldConfig;
    deckDef: DeckDefinition;
    handSize: number;
    currentHand: string[];
    openSlots: number;
    candidates: Opportunity[];
}

/**
 * Validate the deck, hand, and candidate set without mutating deck charges or
 * action balances. Route handlers use this to reject full hands or empty decks
 * before charging anything.
 */
export const inspectDeckDraw = async (
    character: CharacterDocument,
    deckId: string,
    gameData: WorldConfig,
): Promise<DeckDrawPlan> => {
    const deckDef = gameData.decks[deckId];
    if (!deckDef) throw new Error(`Deck definition '${deckId}' not found.`);

    const engine = new GameEngine(character.qualities, gameData, character.equipment);
    const handSizeStr = engine.evaluateText(`{${deckDef.hand_size || 3}}`);
    const handSize = parseInt(handSizeStr, 10) || 3;

    const allContent = await getStorylets(character.storyId);
    character = validateOpportunityHand(character, deckId, gameData, allContent);
    const currentHand = character.opportunityHands?.[deckId] || [];

    const candidates = allContent.filter((op: Storylet | Opportunity) => {
        if (!('deck' in op) || op.deck !== deckId) return false;
        if (currentHand.includes(op.id)) return false;

        if (op.draw_condition) {
            return engine.evaluateCondition(op.draw_condition);
        }

        return true;
    }) as Opportunity[];

    return {
        character,
        gameData,
        deckDef,
        handSize,
        currentHand,
        openSlots: openSlots(handSize, currentHand.length),
        candidates,
    };
};

/**
 * Commit an inspected draw: consume at most one deck charge, then select
 * distinct cards. Callers must have validated open slots and candidates first.
 */
export const applyDeckDraw = (
    plan: DeckDrawPlan,
    count: number,
    random: () => number = Math.random,
): { character: CharacterDocument, drawnCards: Opportunity[] } => {
    const { deckDef, gameData } = plan;
    const character = plan.character;
    const deckId = deckDef.id;

    const engine = new GameEngine(character.qualities, gameData, character.equipment);
    const deckSizeStr = engine.evaluateText(`{${deckDef.deck_size || '0'}}`);
    const deckSize = parseInt(deckSizeStr, 10);

    if (deckSize > 0) {
        const currentCharges = character.deckCharges?.[deckId] ?? 0;
        if (currentCharges <= 0) throw new Error("Deck is empty (no charges).");

        if (!character.deckCharges) character.deckCharges = {};
        character.deckCharges[deckId] = currentCharges - 1;

        if (currentCharges === deckSize) {
            if (!character.lastDeckUpdate) character.lastDeckUpdate = {};

            if (deckDef.timer === 'sync_actions' && character.lastActionTimestamp) {
                character.lastDeckUpdate[deckId] = new Date(character.lastActionTimestamp);
            } else {
                character.lastDeckUpdate[deckId] = new Date();
            }
        }
    }

    const drawnCards = selectWeightedUnique(
        plan.candidates,
        count,
        card => CARD_FREQUENCY_WEIGHTS[card.frequency || "Standard"] || CARD_FREQUENCY_WEIGHTS.Standard,
        random,
    );
    if (drawnCards.length === 0) throw new Error("No eligible cards available in this deck.");

    if (!character.opportunityHands) character.opportunityHands = {};
    const currentHand = character.opportunityHands[deckId] || [];
    character.opportunityHands[deckId] = [...currentHand, ...drawnCards.map(card => card.id)];

    return { character, drawnCards };
};

/** Legacy single-card draw used by callers that have not adopted deal mode. */
export const drawCards = async (
    character: CharacterDocument,
    deckId: string,
    gameData: WorldConfig,
): Promise<{ character: CharacterDocument, drawnCard: Opportunity }> => {
    const plan = await inspectDeckDraw(character, deckId, gameData);
    if (plan.openSlots <= 0) throw new Error("Hand is full.");
    if (plan.candidates.length === 0) throw new Error("No eligible cards available in this deck.");
    const { character: updated, drawnCards } = applyDeckDraw(plan, 1);
    return { character: updated, drawnCard: drawnCards[0] };
};

/** Fill the open hand slots, or as many as eligible candidates allow. */
export const dealCards = async (
    character: CharacterDocument,
    deckId: string,
    gameData: WorldConfig,
    random: () => number = Math.random,
): Promise<{ character: CharacterDocument, drawnCards: Opportunity[] }> => {
    const plan = await inspectDeckDraw(character, deckId, gameData);
    if (plan.openSlots <= 0) throw new Error("Hand is full.");
    if (plan.candidates.length === 0) throw new Error("No eligible cards available in this deck.");
    return applyDeckDraw(plan, Math.min(plan.openSlots, plan.candidates.length), random);
};

export const validateOpportunityHand = (
    character: CharacterDocument,
    deckId: string,
    gameData: WorldConfig,
    allContent: (Storylet | Opportunity)[]
): CharacterDocument => {
    if (!character.opportunityHands || !character.opportunityHands[deckId]) {
        return character;
    }

    const engine = new GameEngine(character.qualities, gameData, character.equipment);
    if (character.dynamicQualities) {
        engine.dynamicQualities = { ...character.dynamicQualities };
        Object.assign(engine.worldContent.qualities, character.dynamicQualities);
    }
    const currentHand = character.opportunityHands[deckId];

    // Get all opportunity definitions for this deck
    const deckOpportunities = allContent.filter((op): op is Opportunity =>
        'deck' in op && op.deck === deckId
    );

    // Create a map of opportunity IDs to their definitions for quick lookup
    const opportunityMap = new Map<string, Opportunity>();
    deckOpportunities.forEach(op => opportunityMap.set(op.id, op as Opportunity));

    // Filter out invalid transient cards
    const validHand = currentHand.filter(cardId => {
        const opportunity = opportunityMap.get(cardId);
        if (!opportunity) {
            // Card definition not found, remove it
            return false;
        }

        // Check if card has keep_if_invalid flag
        if (opportunity.keep_if_invalid) {
            // Keep the card even if invalid
            return true;
        }

        // Check draw_condition for transient cards
        if (opportunity.draw_condition) {
            const isValid = engine.evaluateCondition(opportunity.draw_condition);
            if (!isValid) {
                // Transient card with failed draw_condition, remove it
                return false;
            }
        }

        // Card is valid or has no draw_condition
        return true;
    });

    // Update character if hand changed
    if (validHand.length !== currentHand.length) {
        character.opportunityHands[deckId] = validHand;
    }

    return character;
};

export const maybeAutoPlayCard = (
    character: CharacterDocument,
    gameData: WorldConfig,
    drawnCard: Opportunity,
    deckId: string
): CharacterDocument => {
    // Create engine with current character state
    const engine = new GameEngine(character.qualities, gameData, character.equipment);
    if (character.dynamicQualities) {
        engine.dynamicQualities = { ...character.dynamicQualities };
        Object.assign(engine.worldContent.qualities, character.dynamicQualities);
    }

    // Evaluate tags (support ScribeScript)
    const effectiveTags = (drawnCard.tags || []).map(tag => {
        if (tag.includes('{')) {
            return engine.evaluateText(tag).trim();
        }
        return tag;
    }).filter(Boolean);

    if (!effectiveTags.includes('play_on_draw')) {
        return character;
    }

    // Find eligible options
    const eligibleOptions = (drawnCard.options || []).filter(option => {
        if (option.visible_if && !engine.evaluateCondition(option.visible_if)) {
            return false;
        }
        if (option.unlock_if && !engine.evaluateCondition(option.unlock_if)) {
            return false;
        }
        return true;
    });

    if (eligibleOptions.length === 0) {
        // No eligible option, card stays in hand
        return character;
    }

    // Set this card as the active storylet/opportunity
    // The frontend will detect currentStoryletId and display the card
    character.currentStoryletId = drawnCard.id;

    // Card remains in hand - it will be removed when resolved by the player
    // through the normal resolution flow

    return character;
};