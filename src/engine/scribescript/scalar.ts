type Scalar = number | string | boolean | null | undefined;
type Operator = '+' | '-' | '*' | '/' | '%' | '**' | '<<' | '>>' | '>>>' | '&' | '^' | '|' |
    '==' | '===' | '!=' | '!==' | '<' | '<=' | '>' | '>=' | '&&' | '||' | '??' | '!' | '~';

type Expression =
    | { kind: 'value'; value: Scalar }
    | { kind: 'group'; value: Expression }
    | { kind: 'unary'; operator: Operator; operand: Expression }
    | { kind: 'binary'; operator: Operator; left: Expression; right: Expression }
    | { kind: 'conditional'; condition: Expression; yes: Expression; no: Expression }
    | { kind: 'call'; name: string; args: Expression[] };

type Token = { kind: 'number' | 'string' | 'word' | 'symbol' | 'end'; text: string; offset: number };

const precedence = new Map<string, number>([
    ['??', 1], ['||', 1], ['&&', 2], ['|', 3], ['^', 4], ['&', 5],
    ...['==', '===', '!=', '!=='].map(operator => [operator, 6] as const),
    ...['<', '<=', '>', '>='].map(operator => [operator, 7] as const),
    ...['<<', '>>', '>>>'].map(operator => [operator, 8] as const),
    ['+', 9], ['-', 9], ['*', 10], ['/', 10], ['%', 10], ['**', 11],
]);

const mathFunctions = new Map<string, (...args: number[]) => number>([
    ['abs', Math.abs], ['ceil', Math.ceil], ['floor', Math.floor], ['round', Math.round],
    ['trunc', Math.trunc], ['min', Math.min], ['max', Math.max], ['pow', Math.pow],
    ['sqrt', Math.sqrt], ['cbrt', Math.cbrt], ['sign', Math.sign], ['exp', Math.exp],
    ['log', Math.log], ['log2', Math.log2], ['log10', Math.log10], ['sin', Math.sin],
    ['cos', Math.cos], ['tan', Math.tan], ['asin', Math.asin], ['acos', Math.acos],
    ['atan', Math.atan], ['atan2', Math.atan2], ['hypot', Math.hypot],
    ['acosh', Math.acosh], ['asinh', Math.asinh], ['atanh', Math.atanh],
    ['clz32', Math.clz32], ['cosh', Math.cosh], ['expm1', Math.expm1], ['fround', Math.fround],
    ['imul', Math.imul], ['log1p', Math.log1p], ['sinh', Math.sinh], ['tanh', Math.tanh],
    ['random', () => Math.random()],
]);

const constants = new Map<string, Scalar>([
    ['true', true], ['false', false], ['null', null], ['undefined', undefined],
    ['NaN', NaN], ['Infinity', Infinity], ['Math.PI', Math.PI], ['Math.E', Math.E],
    ['Math.LN2', Math.LN2], ['Math.LN10', Math.LN10], ['Math.LOG2E', Math.LOG2E],
    ['Math.LOG10E', Math.LOG10E], ['Math.SQRT1_2', Math.SQRT1_2], ['Math.SQRT2', Math.SQRT2],
]);

/** Report the location for callers that validate a scalar expression directly. */
export class ScalarSyntaxError extends SyntaxError {
    constructor(readonly offset: number, message: string) {
        super(`${message} at offset ${offset}`);
    }
}

/** Scan scalar tokens, retaining offsets and rejecting unrecognized symbols. */
function tokenize(source: string): Token[] {
    const pattern = /(?<space>\s+)|(?<number>0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|(?<string>"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*')|(?<word>[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)|(?<symbol>>>>|===|!==|<<|>>|<=|>=|==|!=|&&|\|\||\?\?|\*\*|\+\+|--|[()+*/%<>&^|!~?:,\-])/y;
    const tokens: Token[] = [];
    let offset = 0;
    while (offset < source.length) {
        pattern.lastIndex = offset;
        const match = pattern.exec(source);
        if (!match) throw new ScalarSyntaxError(offset, 'Unexpected character');
        const groups = match.groups!;
        if (!groups.space) {
            if (tokens.length >= 512) throw new ScalarSyntaxError(offset, 'Expression has too many tokens');
            const kind = groups.number ? 'number' : groups.string ? 'string' : groups.word ? 'word' : 'symbol';
            tokens.push({ kind, text: match[0], offset });
        }
        offset = pattern.lastIndex;
    }
    tokens.push({ kind: 'end', text: '', offset });
    return tokens;
}

const escapes: Record<string, string> = {
    n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '\n': '', '\r': '',
};

/** Decode quoted scalar text without invoking the JavaScript runtime parser. */
function decodeString(token: Token): string {
    return token.text.slice(1, -1).replace(/\\(?:\r\n|u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[0-7]{1,3}|[\s\S])/g, (escaped, index: number) => {
        const value = escaped.slice(1);
        if (value === '\r\n') return '';
        if (value.startsWith('u{')) {
            const point = Number.parseInt(value.slice(2, -1), 16);
            if (point <= 0x10ffff) return String.fromCodePoint(point);
            throw new ScalarSyntaxError(token.offset + index + 1, 'Invalid Unicode escape');
        }
        if (/^[ux][\da-fA-F]+$/.test(value)) return String.fromCharCode(Number.parseInt(value.slice(1), 16));
        if (value === 'x' || value === 'u') throw new ScalarSyntaxError(token.offset + index + 1, 'Incomplete escape');
        if (/^[0-7]+$/.test(value)) {
            const digits = value.length === 3 && value[0] > '3' ? value.slice(0, 2) : value;
            return String.fromCharCode(Number.parseInt(digits, 8)) + value.slice(digits.length);
        }
        return Object.prototype.hasOwnProperty.call(escapes, value) ? escapes[value] : value;
    });
}

/** Parse an expression with binding powers and require the complete input. */
export function parseScalar(source: string): Expression {
    const tokens = tokenize(source);
    let cursor = 0;
    const peek = () => tokens[cursor];
    const take = (symbol: string) => {
        if (peek().text !== symbol) throw new ScalarSyntaxError(peek().offset, `Expected "${symbol}"`);
        cursor++;
    };

    const parse = (minimum: number, depth: number): Expression => {
        if (depth > 64) throw new ScalarSyntaxError(peek().offset, 'Expression nesting exceeds 64');
        let left = primary(depth);
        for (;;) {
            const token = peek();
            const power = precedence.get(token.text);
            if (power === undefined || power < minimum) break;
            cursor++;
            const right = parse(token.text === '**' ? power : power + 1, depth + 1);
            const operator = token.text as Operator;
            checkNullishMix(operator, left, token.offset);
            checkNullishMix(operator, right, token.offset);
            left = { kind: 'binary', operator, left, right };
        }
        if (minimum === 0 && peek().text === '?') {
            cursor++;
            const yes = parse(0, depth + 1);
            take(':');
            left = { kind: 'conditional', condition: left, yes, no: parse(0, depth + 1) };
        }
        return left;
    };

    const primary = (depth: number): Expression => {
        const token = peek();
        cursor++;
        if (token.kind === 'number') {
            const value = /^0[0-7]+$/.test(token.text) ? Number.parseInt(token.text, 8) : Number(token.text);
            return { kind: 'value', value };
        }
        if (token.kind === 'string') return { kind: 'value', value: decodeString(token) };
        if (token.text === '(') {
            const value = parse(0, depth + 1);
            take(')');
            return { kind: 'group', value };
        }
        if (['!', '~', '+', '-'].includes(token.text)) {
            const operand = parse(12, depth + 1);
            if (peek().text === '**') throw new ScalarSyntaxError(peek().offset, 'Group the unary base before exponentiation');
            return { kind: 'unary', operator: token.text as Operator, operand };
        }
        if (constants.has(token.text)) return { kind: 'value', value: constants.get(token.text) };
        if (token.text.startsWith('Math.') && mathFunctions.has(token.text.slice(5))) {
            take('(');
            const args: Expression[] = [];
            while (peek().text !== ')') {
                args.push(parse(0, depth + 1));
                if (peek().text !== ',') break;
                cursor++;
            }
            take(')');
            return { kind: 'call', name: token.text.slice(5), args };
        }
        throw new ScalarSyntaxError(token.offset, 'Expected a scalar value');
    };

    const tree = parse(0, 0);
    if (peek().kind !== 'end') throw new ScalarSyntaxError(peek().offset, 'Unexpected token');
    return tree;
}

/** Require a group where nullish coalescing meets a Boolean operator. */
function checkNullishMix(operator: Operator, operand: Expression, offset: number): void {
    if (operand.kind !== 'binary') return;
    const boolean = (op: Operator) => op === '&&' || op === '||';
    if ((operator === '??' && boolean(operand.operator)) || (boolean(operator) && operand.operator === '??')) {
        throw new ScalarSyntaxError(offset, 'Group nullish coalescing and Boolean operators separately');
    }
}

/** Apply primitive operators using the same numeric and string coercions as authored legacy expressions. */
function binary(operator: Operator, left: Scalar, right: Scalar): Scalar {
    switch (operator) {
        case '+': return typeof left === 'string' || typeof right === 'string'
            ? String(left) + String(right) : Number(left) + Number(right);
        case '==': return left == right;
        case '!=': return left != right;
        case '===': return left === right;
        case '!==': return left !== right;
        case '<': return typeof left === 'string' && typeof right === 'string' ? left < right : Number(left) < Number(right);
        case '<=': return typeof left === 'string' && typeof right === 'string' ? left <= right : Number(left) <= Number(right);
        case '>': return typeof left === 'string' && typeof right === 'string' ? left > right : Number(left) > Number(right);
        case '>=': return typeof left === 'string' && typeof right === 'string' ? left >= right : Number(left) >= Number(right);
    }

    const a = Number(left);
    const b = Number(right);
    switch (operator) {
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '**': return a ** b;
        case '<<': return a << b;
        case '>>': return a >> b;
        case '>>>': return a >>> b;
        case '&': return a & b;
        case '^': return a ^ b;
        case '|': return a | b;
        default: throw new Error(`Unexpected binary operator ${operator}`);
    }
}

/** Evaluate scalar syntax with short-circuiting and a fixed set of built-ins. */
export function evaluateScalar(tree: Expression): Scalar {
    switch (tree.kind) {
        case 'value': return tree.value;
        case 'group': return evaluateScalar(tree.value);
        case 'call': return mathFunctions.get(tree.name)!(...tree.args.map(arg => Number(evaluateScalar(arg))));
        case 'conditional': return evaluateScalar(tree.condition) ? evaluateScalar(tree.yes) : evaluateScalar(tree.no);
        case 'unary': {
            const value = evaluateScalar(tree.operand);
            switch (tree.operator) {
                case '!': return !value;
                case '~': return ~Number(value);
                case '-': return -Number(value);
                default: return Number(value);
            }
        }
        case 'binary': {
            const left = evaluateScalar(tree.left);
            switch (tree.operator) {
                case '&&': return left && evaluateScalar(tree.right);
                case '||': return left || evaluateScalar(tree.right);
                case '??': return left ?? evaluateScalar(tree.right);
                default: return binary(tree.operator, left, evaluateScalar(tree.right));
            }
        }
    }
}

/** The template language also accepts unquoted prose, which remains literal on a syntax miss. */
export function evaluateScalarOrLiteral(source: string): string | number | boolean {
    try {
        return evaluateScalar(parseScalar(source)) as string | number | boolean;
    } catch (error) {
        if (error instanceof ScalarSyntaxError) return source;
        throw error;
    }
}
