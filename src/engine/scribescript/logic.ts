// src/engine/scribescript/logic.ts
import { PlayerQualities, QualityDefinition, QualityState } from '../models';
import { ScribeEvaluator, TraceLogger } from './types';
import { resolveComplexExpression } from './variables';
import { splitTopLevelBoolean, unwrapOuterParentheses } from './boolean';

export function evaluateCondition(
    expression: string | undefined, 
    qualities: PlayerQualities, 
    defs: Record<string, QualityDefinition>, 
    self: { qid: string, state: QualityState } | null, 
    resolutionRoll: number, 
    aliases: Record<string, string>, 
    errors: string[] | undefined,
    logger: TraceLogger | undefined,
    depth: number,
    evaluator: ScribeEvaluator
): boolean {
    if (!expression) return true;
    const trimExpr = expression.trim();
    try {
        const orParts = splitTopLevelBoolean(trimExpr, '||');
        if (orParts) {
            return orParts.some(part => evaluateCondition(part, qualities, defs, self, resolutionRoll, aliases, errors, logger, depth, evaluator));
        }
        const andParts = splitTopLevelBoolean(trimExpr, '&&');
        if (andParts) {
            return andParts.every(part => evaluateCondition(part, qualities, defs, self, resolutionRoll, aliases, errors, logger, depth, evaluator));
        }
        const unwrapped = unwrapOuterParentheses(trimExpr);
        if (unwrapped !== null) {
            return evaluateCondition(unwrapped, qualities, defs, self, resolutionRoll, aliases, errors, logger, depth, evaluator);
        }
        if (trimExpr.startsWith('!')) {
            return !evaluateCondition(trimExpr.slice(1), qualities, defs, self, resolutionRoll, aliases, errors, logger, depth, evaluator);
        }

                const operatorMatch = trimExpr.match(/(!=|>=|<=|==|=|>|<)/);
        if (!operatorMatch) {
            const val = resolveComplexExpression(trimExpr, qualities, defs, aliases, self, resolutionRoll, errors, undefined, depth, evaluator);
            const result = val === 'true' || val === true || Number(val) > 0;
            
            if (logger) {
                logger(`[Check] Is '${trimExpr}' true? Value: ${val} -> ${result ? 'YES' : 'NO'}`, depth, result ? 'SUCCESS' : 'WARN');
            }
            return result;
        }
        
        const operator = operatorMatch[0];
        const index = operatorMatch.index!;
        let leftRaw = trimExpr.substring(0, index).trim();
        if (leftRaw === '' && self) leftRaw = '$.';

        const leftVal = resolveComplexExpression(leftRaw, qualities, defs, aliases, self, resolutionRoll, errors, undefined, depth, evaluator);
        const rightVal = resolveComplexExpression(trimExpr.substring(index + operator.length).trim(), qualities, defs, aliases, self, resolutionRoll, errors, undefined, depth, evaluator);

        let result = false;
        
        // Some comparisons were failing, because the parser pipeline was turning numbers into strings 
        // or trying to compare strings prepared for safeEval using multiple quotes.
        // This operation tries to revert that by seeing if these are numbers, actually, or whether they compary without quotes.
        if (operator === '==' || operator === '=' || operator === '!=') {
            // 1. Convert both to strings and STRIP literal quotes
            const cleanLeft = String(leftVal).replace(/^['"]|['"]$/g, '').trim();
            const cleanRight = String(rightVal).replace(/^['"]|['"]$/g, '').trim();

            // 2. Perform a clean comparison
            let isEqual = (cleanLeft === cleanRight);

            // 3. Fallback for numbers (handles "1" == 1)
            if (!isEqual) {
                const lNum = Number(cleanLeft);
                const rNum = Number(cleanRight);
                if (!isNaN(lNum) && !isNaN(rNum)) {
                    isEqual = (lNum === rNum);
                }
            }

            if (operator === '!=') return !isEqual;
            return isEqual;
        }
        else {
            const lNum = Number(leftVal);
            const rNum = Number(rightVal);
            if (!isNaN(lNum) && !isNaN(rNum)) {
                switch (operator) {
                    case '>': result = lNum > rNum; break;
                    case '<': result = lNum < rNum; break;
                    case '>=': result = lNum >= rNum; break;
                    case '<=': result = lNum <= rNum; break;
                }
            }
        }

        if (logger) {
            logger(`[Check] ${leftRaw} (${leftVal}) ${operator} ${rightVal} ? -> ${result}`, depth, result ? 'SUCCESS' : 'INFO');
        }

        return result;

    } catch (e: any) {
        if (errors) errors.push(`Condition Error "${expression}": ${e.message}`);
        return false;
    }
}