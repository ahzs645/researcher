// Arithmetic between a paper's numbers, such as `100 * (tau_new - tau_old) /
// tau_old`. A small parser of its own: a paper can come from someone else, and
// text in it must never run as code.

export type ArithmeticNode =
  | { kind: 'number'; value: number }
  | { kind: 'name'; name: string }
  | { kind: 'negative'; of: ArithmeticNode }
  | {
      kind: 'operation';
      operator: '+' | '-' | '*' | '/' | '^';
      left: ArithmeticNode;
      right: ArithmeticNode;
    }
  | { kind: 'call'; function: ArithmeticFunction; parts: ArithmeticNode[] };

const FUNCTIONS = {
  abs: { least: 1, most: 1, apply: ([value]: number[]) => Math.abs(value) },
  sqrt: { least: 1, most: 1, apply: ([value]: number[]) => Math.sqrt(value) },
  exp: { least: 1, most: 1, apply: ([value]: number[]) => Math.exp(value) },
  ln: { least: 1, most: 1, apply: ([value]: number[]) => Math.log(value) },
  log10: { least: 1, most: 1, apply: ([value]: number[]) => Math.log10(value) },
  min: {
    least: 1,
    most: 20,
    apply: (values: number[]) => Math.min(...values),
  },
  max: {
    least: 1,
    most: 20,
    apply: (values: number[]) => Math.max(...values),
  },
} as const;

type ArithmeticFunction = keyof typeof FUNCTIONS;

export const ARITHMETIC_FUNCTION_NAMES = Object.keys(FUNCTIONS);

const isFunctionName = (name: string): name is ArithmeticFunction =>
  Object.hasOwn(FUNCTIONS, name);

export class ArithmeticError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArithmeticError';
  }
}

const TOKEN_RE =
  /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z]\w*)|([-+*/^(),]))/y;

const LONGEST_EXPRESSION = 500;
const DEEPEST_NESTING = 50;

type Token = { text: string; kind: 'number' | 'name' | 'sign' };

const readTokens = (expression: string): Token[] => {
  if (expression.length > LONGEST_EXPRESSION) {
    throw new ArithmeticError(
      `A calculation holds up to ${LONGEST_EXPRESSION} characters.`,
    );
  }
  const source = expression
    .replace(/[\u2212\u2013]/g, '-')
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .trimEnd();
  const tokens: Token[] = [];
  TOKEN_RE.lastIndex = 0;
  let index = 0;
  while (index < source.length) {
    TOKEN_RE.lastIndex = index;
    const match = TOKEN_RE.exec(source);
    if (match === null) {
      throw new ArithmeticError(
        `“${source.slice(index).trim().slice(0, 12)}” cannot be read here.`,
      );
    }
    index = TOKEN_RE.lastIndex;
    const [, number, name, sign] = match;
    tokens.push(
      number !== undefined
        ? { text: number, kind: 'number' }
        : name !== undefined
          ? { text: name, kind: 'name' }
          : { text: sign, kind: 'sign' },
    );
  }
  return tokens;
};

export const parseArithmetic = (expression: string): ArithmeticNode => {
  const tokens = readTokens(expression);
  if (tokens.length === 0) throw new ArithmeticError('Write a calculation.');
  let place = 0;
  let depth = 0;

  const isNext = (...signs: string[]): boolean =>
    tokens[place]?.kind === 'sign' && signs.includes(tokens[place].text);
  const take = (sign: string) => {
    if (!isNext(sign)) {
      throw new ArithmeticError(
        place < tokens.length
          ? `“${sign}” is missing before “${tokens[place].text}”.`
          : `“${sign}” is missing at the end.`,
      );
    }
    place += 1;
  };

  const readSum = (): ArithmeticNode => {
    depth += 1;
    if (depth > DEEPEST_NESTING) {
      throw new ArithmeticError('The calculation has too many brackets.');
    }
    let left = readProduct();
    while (isNext('+', '-')) {
      const operator = tokens[place].text as '+' | '-';
      place += 1;
      left = { kind: 'operation', operator, left, right: readProduct() };
    }
    depth -= 1;
    return left;
  };

  const readProduct = (): ArithmeticNode => {
    let left = readSigned();
    while (isNext('*', '/')) {
      const operator = tokens[place].text as '*' | '/';
      place += 1;
      left = { kind: 'operation', operator, left, right: readSigned() };
    }
    return left;
  };

  const readSigned = (): ArithmeticNode => {
    let isNegative = false;
    while (isNext('+', '-')) {
      if (tokens[place].text === '-') isNegative = !isNegative;
      place += 1;
    }
    const value = readPower();
    // -a^2 is -(a^2), as it is written on paper.
    return isNegative ? { kind: 'negative', of: value } : value;
  };

  const readPower = (): ArithmeticNode => {
    const left = readSingle();
    if (!isNext('^')) return left;
    place += 1;
    depth += 1;
    if (depth > DEEPEST_NESTING) {
      throw new ArithmeticError('The calculation has too many powers.');
    }
    const power: ArithmeticNode = {
      kind: 'operation',
      operator: '^',
      left,
      right: readSigned(),
    };
    depth -= 1;
    return power;
  };

  const readSingle = (): ArithmeticNode => {
    const token = tokens[place];
    if (token === undefined) {
      throw new ArithmeticError('The calculation stops too early.');
    }
    if (token.kind === 'number') {
      place += 1;
      return { kind: 'number', value: Number(token.text) };
    }
    if (token.kind === 'name') {
      place += 1;
      if (!isNext('(')) return { kind: 'name', name: token.text };
      if (!isFunctionName(token.text)) {
        throw new ArithmeticError(
          `“${token.text}” is not a function. There are ${ARITHMETIC_FUNCTION_NAMES.join(', ')}.`,
        );
      }
      take('(');
      const parts = [readSum()];
      while (isNext(',')) {
        place += 1;
        parts.push(readSum());
      }
      take(')');
      const { least, most } = FUNCTIONS[token.text];
      if (parts.length < least || parts.length > most) {
        throw new ArithmeticError(
          `“${token.text}” takes ${most === 1 ? 'one number' : `up to ${most} numbers`}.`,
        );
      }
      return { kind: 'call', function: token.text, parts };
    }
    if (token.text !== '(') {
      throw new ArithmeticError(`A number is missing before “${token.text}”.`);
    }
    take('(');
    const inside = readSum();
    take(')');
    return inside;
  };

  const tree = readSum();
  if (place < tokens.length) {
    throw new ArithmeticError(
      `An operator is missing before “${tokens[place].text}”.`,
    );
  }
  return tree;
};

export const namesInArithmetic = (node: ArithmeticNode): string[] => {
  switch (node.kind) {
    case 'number':
      return [];
    case 'name':
      return [node.name];
    case 'negative':
      return namesInArithmetic(node.of);
    case 'operation':
      return [
        ...new Set([
          ...namesInArithmetic(node.left),
          ...namesInArithmetic(node.right),
        ]),
      ];
    case 'call':
      return [...new Set(node.parts.flatMap(namesInArithmetic))];
  }
};

// `numberOf` throws for a name without a number, which stops the calculation.
export const calculateArithmetic = (
  node: ArithmeticNode,
  numberOf: (name: string) => number,
): number => {
  const calculate = (part: ArithmeticNode): number => {
    switch (part.kind) {
      case 'number':
        return part.value;
      case 'name':
        return numberOf(part.name);
      case 'negative':
        return -calculate(part.of);
      case 'call':
        return FUNCTIONS[part.function].apply(part.parts.map(calculate));
      case 'operation': {
        const [left, right] = [calculate(part.left), calculate(part.right)];
        switch (part.operator) {
          case '+':
            return left + right;
          case '-':
            return left - right;
          case '*':
            return left * right;
          case '/':
            if (right === 0) {
              throw new ArithmeticError('The calculation divides by zero.');
            }
            return left / right;
          case '^':
            return left ** right;
        }
      }
    }
  };
  const result = calculate(node);
  if (!Number.isFinite(result)) {
    throw new ArithmeticError('The calculation has no result.');
  }
  return result;
};
