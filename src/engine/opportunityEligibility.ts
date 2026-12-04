import type { GameEngine } from './gameEngine';
import type { CharacterDocument, Opportunity, Storylet } from './models';

type Conditions = Pick<GameEngine, 'evaluateCondition'>;

export function isHeldOpportunity(character: CharacterDocument, card: Opportunity): boolean {
    return character.opportunityHands?.[card.deck]?.includes(card.id) ?? false;
}

export function isExpiredOpportunity(card: Opportunity, engine: Conditions): boolean {
    return !card.keep_if_invalid && !!card.draw_condition && !engine.evaluateCondition(card.draw_condition);
}

/** Redirects may open a card outside the hand, independently of its draw condition. */
export function isExpiredHeldEvent(
    character: CharacterDocument, event: Storylet | Opportunity, engine: Conditions,
): boolean {
    return 'deck' in event && isHeldOpportunity(character, event) && isExpiredOpportunity(event, engine);
}
