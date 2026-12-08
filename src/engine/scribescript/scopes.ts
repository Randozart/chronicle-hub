import type { EndingAwards, PlayerQualities, TargetEvalContext } from '../models';

export const SCOPED_REFERENCE = /^\$\$([a-zA-Z_][\w]*)\.([a-zA-Z0-9_]+)((?:\.[a-zA-Z0-9_]+)*)$/;
export const SCOPED_TOKEN = String.raw`\$\$[a-zA-Z_][\w]*\.[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*`;

export interface ScribeScopes {
    world?: PlayerQualities;
    target?: TargetEvalContext | null;
    account?: EndingAwards;
}
