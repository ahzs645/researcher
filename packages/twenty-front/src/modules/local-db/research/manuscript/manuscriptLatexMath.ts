// LaTeX maths → a small tree. One reading of the source, so an equation says
// the same thing in Word (which gets real OMML from this tree) and in PDF
// prose (which gets raised and lowered runs from it). It covers what papers
// write; a command it does not know keeps its name rather than disappearing.

import { COMMAND_TEXT } from './manuscriptMathGlyphs';

export type LatexMathStyle = 'normal' | 'upright' | 'bold' | 'boldItalic';

export type LatexMathNode =
  | { kind: 'text'; text: string; style: LatexMathStyle }
  // `explicit` separates `\,` from a space typed between two symbols, which
  // LaTeX itself ignores.
  | { kind: 'space'; text: string; explicit: boolean }
  | {
      kind: 'fraction';
      numerator: LatexMathNode[];
      denominator: LatexMathNode[];
      bar: boolean;
    }
  | { kind: 'radical'; degree?: LatexMathNode[]; body: LatexMathNode[] }
  | {
      kind: 'script';
      base: LatexMathNode[];
      sub?: LatexMathNode[];
      sup?: LatexMathNode[];
    }
  | {
      kind: 'nary';
      symbol: string;
      sub?: LatexMathNode[];
      sup?: LatexMathNode[];
      body: LatexMathNode[];
    }
  | { kind: 'accent'; accent: string; body: LatexMathNode[] }
  | { kind: 'delimited'; open: string; close: string; body: LatexMathNode[] }
  | {
      kind: 'limit';
      base: LatexMathNode[];
      under?: LatexMathNode[];
      over?: LatexMathNode[];
    }
  | { kind: 'rows'; rows: LatexMathNode[][][] };

const SPACING_COMMANDS: Record<string, string> = {
  ',': ' ',
  ':': ' ',
  ';': ' ',
  '!': '',
  ' ': ' ',
  quad: '  ',
  qquad: '    ',
  thinspace: ' ',
  enspace: ' ',
  nbsp: ' ',
};

// Combining marks: an accent binds to its whole base.
const ACCENT_COMMANDS: Record<string, string> = {
  acute: '\u0301',
  bar: '\u0304',
  overline: '\u0304',
  ddot: '\u0308',
  dot: '\u0307',
  grave: '\u0300',
  hat: '\u0302',
  tilde: '\u0303',
  vec: '\u20d7',
  widehat: '\u0302',
  widetilde: '\u0303',
};

const NARY_COMMANDS: Record<string, string> = {
  bigcap: '⋂',
  bigcup: '⋃',
  coprod: '∐',
  iint: '∬',
  iiint: '∭',
  int: '∫',
  oint: '∮',
  prod: '∏',
  sum: '∑',
};

const FUNCTION_COMMANDS = new Set([
  'arccos',
  'arcsin',
  'arctan',
  'arg',
  'cos',
  'cosh',
  'cot',
  'csc',
  'dim',
  'exp',
  'ker',
  'lg',
  'ln',
  'log',
  'sec',
  'sin',
  'sinh',
  'tan',
  'tanh',
]);

// These set their subscript underneath.
const LIMIT_COMMANDS = new Set([
  'argmax',
  'argmin',
  'det',
  'gcd',
  'inf',
  'lim',
  'liminf',
  'limsup',
  'max',
  'min',
  'sup',
]);

const STYLE_COMMANDS: Record<string, LatexMathStyle> = {
  bm: 'boldItalic',
  boldsymbol: 'boldItalic',
  mathbf: 'bold',
  mathit: 'normal',
  mathnormal: 'normal',
  mathrm: 'upright',
  mathsf: 'upright',
  mathtt: 'upright',
  operatorname: 'upright',
};

const TEXT_COMMANDS: Record<string, LatexMathStyle> = {
  mbox: 'upright',
  text: 'upright',
  textbf: 'bold',
  textit: 'normal',
  textnormal: 'upright',
  textrm: 'upright',
  textsf: 'upright',
};

const IGNORED_COMMANDS = new Set([
  'big',
  'Big',
  'bigg',
  'Bigg',
  'bigl',
  'bigr',
  'Bigl',
  'Bigr',
  'biggl',
  'biggr',
  'Biggl',
  'Biggr',
  'displaystyle',
  'limits',
  'middle',
  'nolimits',
  'nonumber',
  'notag',
  'scriptstyle',
  'textstyle',
]);

const MATRIX_DELIMITERS: Record<string, [string, string]> = {
  bmatrix: ['[', ']'],
  Bmatrix: ['{', '}'],
  cases: ['{', ''],
  pmatrix: ['(', ')'],
  vmatrix: ['|', '|'],
  Vmatrix: ['‖', '‖'],
};

const DOUBLE_STRUCK: Record<string, string> = {
  C: 'ℂ',
  E: '𝔼',
  N: 'ℕ',
  P: 'ℙ',
  Q: 'ℚ',
  R: 'ℝ',
  Z: 'ℤ',
};

const glyph = (character: string): string =>
  character === '-' ? '−' : character === "'" ? '′' : character;

const text = (value: string, style: LatexMathStyle): LatexMathNode => ({
  kind: 'text',
  text: value,
  style,
});

// Rows and cells of an environment, split only where no brace or nested
// environment is open.
const splitRows = (source: string): string[][] => {
  const rows: string[][] = [[]];
  let cell = '';
  let depth = 0;
  let index = 0;
  while (index < source.length) {
    const command = /^\\(begin|end|\\|.)/.exec(source.slice(index));
    if (command !== null) {
      if (command[1] === '\\' && depth === 0) {
        rows[rows.length - 1].push(cell);
        rows.push([]);
        cell = '';
        index += 2;
        // `\\[4pt]` carries extra leading, which is layout.
        const leading = /^\s*\[[^\]]*\]/.exec(source.slice(index));
        if (leading !== null) index += leading[0].length;
        continue;
      }
      if (command[1] === 'begin') depth += 1;
      if (command[1] === 'end') depth -= 1;
      cell += command[0];
      index += command[0].length;
      continue;
    }
    const character = source[index];
    if (character === '{') depth += 1;
    if (character === '}') depth -= 1;
    if (character === '&' && depth === 0) {
      rows[rows.length - 1].push(cell);
      cell = '';
    } else {
      cell += character;
    }
    index += 1;
  }
  rows[rows.length - 1].push(cell);
  return rows.filter((row) => row.some((value) => value.trim().length > 0));
};

const parse = (source: string, initialStyle: LatexMathStyle) => {
  let index = 0;

  const skipSpaces = () => {
    while (/\s/.test(source[index] ?? '')) index += 1;
  };

  // `{…}` taken verbatim, for \text and environment names.
  const rawGroup = (): string => {
    skipSpaces();
    if (source[index] !== '{') return source[index++] ?? '';
    const start = index + 1;
    let depth = 0;
    while (index < source.length) {
      if (source[index] === '\\') {
        index += 2;
        continue;
      }
      if (source[index] === '{') depth += 1;
      if (source[index] === '}') depth -= 1;
      index += 1;
      if (depth === 0) return source.slice(start, index - 1);
    }
    return source.slice(start);
  };

  const group = (style: LatexMathStyle): LatexMathNode[] => {
    skipSpaces();
    if (source[index] === '{') {
      index += 1;
      return sequence(style, '}');
    }
    return bareAtom(style);
  };

  const scripts = (
    style: LatexMathStyle,
  ): { sub?: LatexMathNode[]; sup?: LatexMathNode[] } => {
    let sub: LatexMathNode[] | undefined;
    let sup: LatexMathNode[] | undefined;
    for (;;) {
      const ahead = /^\s*([_^'])/.exec(source.slice(index));
      if (ahead === null) return { sub, sup };
      index += ahead[0].length;
      if (ahead[1] === '_') sub = group(style);
      else if (ahead[1] === '^') sup = [...(sup ?? []), ...group(style)];
      else sup = [...(sup ?? []), text('′', 'upright')];
    }
  };

  const withScripts = (
    base: LatexMathNode[],
    style: LatexMathStyle,
  ): LatexMathNode[] => {
    if (base.length === 0) return base;
    const { sub, sup } = scripts(style);
    if (sub === undefined && sup === undefined) return base;
    return [
      {
        kind: 'script',
        base,
        ...(sub === undefined ? {} : { sub }),
        ...(sup === undefined ? {} : { sup }),
      },
    ];
  };

  const delimiter = (): string => {
    skipSpaces();
    if (source[index] !== '\\') {
      const character = source[index++] ?? '';
      return character === '.' ? '' : character;
    }
    const name = /^\\([A-Za-z]+|.)/.exec(source.slice(index))?.[1] ?? '';
    index += name.length + 1;
    if (name === '|') return '‖';
    if (name === 'vert' || name === 'lvert' || name === 'rvert') return '|';
    if (name === 'lVert' || name === 'rVert') return '‖';
    if (name === 'lbrace') return '{';
    if (name === 'rbrace') return '}';
    return COMMAND_TEXT[name] ?? name;
  };

  const environment = (style: LatexMathStyle): LatexMathNode[] => {
    const name = rawGroup().replace(/\*$/, '');
    if (name === 'array') rawGroup();
    const start = index;
    let depth = 1;
    let end = source.length;
    const boundary = /\\(begin|end)\s*\{[^}]*\}/g;
    boundary.lastIndex = index;
    let match: RegExpExecArray | null;
    index = source.length;
    while ((match = boundary.exec(source)) !== null) {
      depth += match[1] === 'begin' ? 1 : -1;
      if (depth === 0) {
        end = match.index;
        index = boundary.lastIndex;
        break;
      }
    }
    const rows = splitRows(source.slice(start, end)).map((row) =>
      row.map((cell) => parse(cell.trim(), style)),
    );
    const body: LatexMathNode[] =
      rows.length === 1 && MATRIX_DELIMITERS[name] === undefined
        ? rows[0].flat()
        : [{ kind: 'rows', rows }];
    const fences = MATRIX_DELIMITERS[name];
    return fences === undefined
      ? body
      : [{ kind: 'delimited', open: fences[0], close: fences[1], body }];
  };

  const command = (style: LatexMathStyle): LatexMathNode[] => {
    const name = /^\\([A-Za-z]+|[\s\S])/.exec(source.slice(index))?.[1] ?? '';
    index += name.length + 1;
    if (/^[A-Za-z]/.test(name) && source[index] === '*') index += 1;

    if (/^(?:[dtc]?frac|nicefrac|sfrac|binom)$/.test(name)) {
      const numerator = group(style);
      const denominator = group(style);
      const fraction: LatexMathNode = {
        kind: 'fraction',
        numerator,
        denominator,
        bar: name !== 'binom',
      };
      return name === 'binom'
        ? [{ kind: 'delimited', open: '(', close: ')', body: [fraction] }]
        : [fraction];
    }
    if (name === 'sqrt') {
      skipSpaces();
      let degree: LatexMathNode[] | undefined;
      if (source[index] === '[') {
        index += 1;
        degree = sequence(style, ']');
      }
      return [
        {
          kind: 'radical',
          ...(degree === undefined ? {} : { degree }),
          body: group(style),
        },
      ];
    }
    if (ACCENT_COMMANDS[name] !== undefined) {
      return [
        { kind: 'accent', accent: ACCENT_COMMANDS[name], body: group(style) },
      ];
    }
    if (SPACING_COMMANDS[name] !== undefined) {
      const value = SPACING_COMMANDS[name];
      return value.length === 0
        ? []
        : [{ kind: 'space', text: value, explicit: true }];
    }
    if (NARY_COMMANDS[name] !== undefined) {
      const ahead = /^\s*\\(?:no)?limits\b/.exec(source.slice(index));
      if (ahead !== null) index += ahead[0].length;
      const limits = scripts(style);
      skipSpaces();
      return [
        {
          kind: 'nary',
          symbol: NARY_COMMANDS[name],
          ...limits,
          body: index < source.length ? atom(style) : [],
        },
      ];
    }
    if (name === 'left') {
      const open = delimiter();
      const body = sequence(style, 'right');
      return [{ kind: 'delimited', open, close: delimiter(), body }];
    }
    if (name === 'begin') return environment(style);
    if (name === 'overset' || name === 'stackrel' || name === 'underset') {
      const limit = group(style);
      const base = group(style);
      return [
        name === 'underset'
          ? { kind: 'limit', base, under: limit }
          : { kind: 'limit', base, over: limit },
      ];
    }
    if (LIMIT_COMMANDS.has(name)) {
      const base = [text(name, 'upright')];
      const { sub, sup } = scripts(style);
      const limited: LatexMathNode[] =
        sub === undefined ? base : [{ kind: 'limit', base, under: sub }];
      return sup === undefined
        ? limited
        : [{ kind: 'script', base: limited, sup }];
    }
    if (FUNCTION_COMMANDS.has(name)) return [text(name, 'upright')];
    if (TEXT_COMMANDS[name] !== undefined) {
      const value = rawGroup().replace(/\\([%&#_{}$ ])/g, '$1');
      return value.length === 0 ? [] : [text(value, TEXT_COMMANDS[name])];
    }
    if (STYLE_COMMANDS[name] !== undefined) return group(STYLE_COMMANDS[name]);
    if (name === 'mathbb') {
      return [
        text(
          [...rawGroup()]
            .map((letter) => DOUBLE_STRUCK[letter] ?? letter)
            .join(''),
          'upright',
        ),
      ];
    }
    if (name === 'mathcal' || name === 'mathscr' || name === 'mathfrak') {
      return group(style);
    }
    if (name === 'label' || name === 'tag' || name === 'hspace') {
      rawGroup();
      return [];
    }
    if (IGNORED_COMMANDS.has(name)) return [];
    if (name === '\\') return [{ kind: 'space', text: ' ', explicit: true }];
    if (name === '|') return [text('‖', 'upright')];
    if (name === 'vert' || name === 'lvert' || name === 'rvert') {
      return [text('|', 'upright')];
    }
    const symbol = COMMAND_TEXT[name];
    if (symbol !== undefined) return [text(symbol, style)];
    // Unknown: keep the name readable rather than the raw backslash form.
    return [text(name, /^[A-Za-z]/.test(name) ? 'upright' : style)];
  };

  const bareAtom = (style: LatexMathStyle): LatexMathNode[] => {
    const character = source[index];
    if (character === undefined) return [];
    if (character === '\\') return command(style);
    if (character === '{') {
      index += 1;
      return sequence(style, '}');
    }
    index += 1;
    if (character === '~') {
      return [{ kind: 'space', text: ' ', explicit: true }];
    }
    if (character === '&') return [];
    return [text(glyph(character), style)];
  };

  const atom = (style: LatexMathStyle): LatexMathNode[] =>
    withScripts(bareAtom(style), style);

  function sequence(
    style: LatexMathStyle,
    stop?: '}' | ']' | 'right',
  ): LatexMathNode[] {
    const nodes: LatexMathNode[] = [];
    while (index < source.length) {
      if (
        stop === 'right' &&
        /^\\right(?![A-Za-z])/.test(source.slice(index))
      ) {
        index += '\\right'.length;
        return nodes;
      }
      if (stop !== undefined && source[index] === stop) {
        index += 1;
        return nodes;
      }
      if (/\s/.test(source[index])) {
        index += 1;
        const last = nodes[nodes.length - 1];
        if (nodes.length > 0 && last?.kind !== 'space') {
          nodes.push({ kind: 'space', text: ' ', explicit: false });
        }
        continue;
      }
      nodes.push(...atom(style));
    }
    return nodes;
  }

  return sequence(initialStyle);
};

export const parseLatexMath = (latex: string): LatexMathNode[] =>
  parse(latex.trim(), 'normal');

// Whether a letter is set in italics: LaTeX slants single variables and
// lower-case Greek, and leaves digits, operators and capital Greek upright.
export const isItalicMathText = (
  value: string,
  style: LatexMathStyle,
): boolean =>
  style === 'boldItalic' ||
  (style === 'normal' && /^[A-Za-zα-ωϑϵϕϱς]+$/.test(value));

const NUMBER_TAG = /\\tag\*?\s*\{([^{}]*)\}/;

// `\tag{3}` numbers a display equation; the number is printed at the margin,
// not inside the equation.
export const splitLatexEquationTag = (
  latex: string,
): { latex: string; label?: string } => {
  const match = NUMBER_TAG.exec(latex);
  if (match === null) return { latex: latex.trim() };
  const label = match[1].trim();
  return {
    latex: latex.replace(NUMBER_TAG, '').trim(),
    ...(label.length > 0 ? { label: `(${label})` } : {}),
  };
};
