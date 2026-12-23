import { COMMAND_BY_GLYPH } from './manuscriptMathGlyphs';
import { decodeXml, xmlChildren, type XmlElement } from './manuscriptXml';

// ── OMML (Word math) → LaTeX ───────────────────────────────────────────────
// OMML is a tree: an `m:sSub` can sit inside another `m:sSub`'s `m:e`. Lazy
// regexes terminate on the *inner* closing tag, which silently dropped the outer
// script (`{C_{i}}_{crustal}` became `C_{i}crustal`). The walker below balances
// open/close tags the way `findMatchingTableEnd` does for nested `w:tbl`.

// Literal `m:t` text is prose, not markup: an unescaped `%` comments out the
// rest of the line and a stray `$` closes the math block early.
const LATEX_ESCAPES: Record<string, string> = {
  '\\': '\\backslash ',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '^': '\\hat{}',
  '−': '-',
  _: '\\_',
  '%': '\\%',
  '~': '\\sim ',
};

// n-ary operators live only in the `m:chr` *attribute*, so a missed match used
// to delete the `∑` entirely. Word omits `m:chr` when the operator is a sum.
const NARY_OPERATORS: Record<string, string> = {
  '∑': '\\sum',
  '∏': '\\prod',
  '∐': '\\coprod',
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '⋃': '\\bigcup',
  '⋂': '\\bigcap',
  '⋀': '\\bigwedge',
  '⋁': '\\bigvee',
};

const ACCENT_COMMANDS: Record<string, string> = {
  '̂': '\\hat',
  '̃': '\\tilde',
  '̄': '\\bar',
  '̇': '\\dot',
  '̈': '\\ddot',
  '̀': '\\grave',
  '́': '\\acute',
  '⃗': '\\vec',
};

const DELIMITER_COMMANDS: Record<string, string> = {
  '{': '\\{',
  '}': '\\}',
  '⟨': '\\langle',
  '⟩': '\\rangle',
  '‖': '\\|',
};

const LATEX_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'lg',
  'exp',
  'lim',
  'max',
  'min',
  'det',
  'deg',
  'gcd',
]);

// Word stores operators as literal glyphs. Inverting the export map keeps the
// round-trip stable: `×` imports as `\times` and exports back to `×`.
const escapeLatexText = (text: string): string =>
  [...text]
    .map((character) => {
      const command = COMMAND_BY_GLYPH[character];
      if (command !== undefined) return `\\${command} `;
      return LATEX_ESCAPES[character] ?? character;
    })
    .join('');

const ommlChildInner = (
  children: XmlElement[],
  name: string,
): string | undefined => children.find((child) => child.name === name)?.inner;

// Word property children (`m:naryPr`, `m:dPr`, …) carry their payload in
// attributes: `<m:chr m:val="∑"/>`.
const ommlPropertyValue = (
  children: XmlElement[],
  propertyName: string,
  valueName: string,
): string | undefined => {
  const properties = ommlChildInner(children, propertyName);
  if (properties === undefined) return undefined;
  const value = xmlChildren(properties).find(
    (child) => child.name === valueName,
  );
  return value === undefined
    ? undefined
    : decodeXml(/m:val="([^"]*)"/.exec(value.attributes)?.[1] ?? '');
};

// A script base only needs braces when it is more than one atom, so `C_{i}` stays
// readable while a nested script becomes `{C_{i}}_{crustal}`.
const scriptBase = (value: string): string =>
  /^(?:\\[A-Za-z]+|[^\\{}])$/.test(value) ? value : `{${value}}`;

// Word writes a variable slanted and a name upright: `m:sty p` on a run is the
// difference between `\\mathrm{abs}` and a·b·s, and `m:nor` is plain text.
const convertOmmlRun = (inner: string): string => {
  const properties = xmlChildren(inner).filter(({ name }) => name === 'm:rPr');
  const body = convertOmmlChildren(inner);
  const settings = xmlChildren(properties[0]?.inner ?? '');
  const style = /m:val="([^"]*)"/.exec(
    settings.find(({ name }) => name === 'm:sty')?.attributes ?? '',
  )?.[1];
  const literal = body.trim();
  if (literal.length === 0) return body;
  if (settings.some(({ name }) => name === 'm:nor')) return `\\text{${body}}`;
  const hasLetters = /^[A-Za-z][A-Za-z0-9 ]*$/.test(literal);
  if (style === 'p') {
    if (LATEX_FUNCTIONS.has(literal)) return `\\${literal} `;
    return hasLetters ? `\\mathrm{${body}}` : body;
  }
  if (style === 'b') return `\\mathbf{${body}}`;
  if (style === 'bi') return `\\boldsymbol{${body}}`;
  return body;
};

const isBarHidden = (fraction: XmlElement): boolean =>
  ommlPropertyValue(xmlChildren(fraction.inner), 'm:fPr', 'm:type') === 'noBar';

const convertOmmlChildren = (xml: string): string =>
  xmlChildren(xml).map(convertOmmlElement).join('');

const convertOmmlElement = (element: XmlElement): string => {
  const { name, inner } = element;
  const children = xmlChildren(inner);
  // Trimmed: every child is composed into a `{…}` group, where padding from a
  // glyph command (`\sim `) or from pretty-printed XML would be noise.
  const part = (childName: string): string =>
    convertOmmlChildren(ommlChildInner(children, childName) ?? '').trim();

  switch (name) {
    case 'm:t':
    case 'w:t':
      return escapeLatexText(decodeXml(inner));
    case 'm:r':
      return convertOmmlRun(inner);
    case 'm:f':
      return `\\frac{${part('m:num')}}{${part('m:den')}}`;
    case 'm:sSub':
      return `${scriptBase(part('m:e'))}_{${part('m:sub')}}`;
    case 'm:sSup':
      return `${scriptBase(part('m:e'))}^{${part('m:sup')}}`;
    case 'm:sSubSup':
      return `${scriptBase(part('m:e'))}_{${part('m:sub')}}^{${part('m:sup')}}`;
    case 'm:nary': {
      const operatorGlyph = ommlPropertyValue(children, 'm:naryPr', 'm:chr');
      const operator =
        operatorGlyph === undefined
          ? '\\sum'
          : (NARY_OPERATORS[operatorGlyph] ?? escapeLatexText(operatorGlyph));
      // Word omits `m:sup` entirely when only a lower limit is set.
      const visibleLimit = (name: 'sub' | 'sup'): string | undefined => {
        const hidden = ommlPropertyValue(children, 'm:naryPr', `m:${name}Hide`);
        if (hidden === '1' || hidden === 'on' || hidden === 'true')
          return undefined;
        const value = ommlChildInner(children, `m:${name}`);
        return value === undefined ||
          convertOmmlChildren(value)
            .replace(/\u200b/g, '')
            .trim() === ''
          ? undefined
          : value;
      };
      const lower = visibleLimit('sub');
      const upper = visibleLimit('sup');
      const limits = [
        lower === undefined ? '' : `_{${convertOmmlChildren(lower).trim()}}`,
        upper === undefined ? '' : `^{${convertOmmlChildren(upper).trim()}}`,
      ].join('');
      return `${operator}${limits} ${part('m:e')}`;
    }
    case 'm:d': {
      const begin = ommlPropertyValue(children, 'm:dPr', 'm:begChr') ?? '(';
      const end = ommlPropertyValue(children, 'm:dPr', 'm:endChr') ?? ')';
      const separator = ommlPropertyValue(children, 'm:dPr', 'm:sepChr') ?? '|';
      const delimiter = (character: string): string =>
        character.length === 0
          ? '.'
          : (DELIMITER_COMMANDS[character] ?? character);
      const parts = children
        .filter((child) => child.name === 'm:e')
        .map((child) => convertOmmlChildren(child.inner).trim());
      const only = xmlChildren(
        children.find((child) => child.name === 'm:e')?.inner ?? '',
      );
      // Two numbers stacked in brackets without a line between them.
      if (only.length === 1 && only[0].name === 'm:f' && isBarHidden(only[0])) {
        const [upper, lower] = ['m:num', 'm:den'].map((side) =>
          convertOmmlChildren(
            ommlChildInner(xmlChildren(only[0].inner), side) ?? '',
          ).trim(),
        );
        if (begin === '(' && end === ')') return `\\binom{${upper}}{${lower}}`;
      }
      return `\\left${delimiter(begin)}${parts.join(separator)}\\right${delimiter(end)}`;
    }
    case 'm:rad': {
      const degree = ommlChildInner(children, 'm:deg');
      const converted =
        degree === undefined ? '' : convertOmmlChildren(degree).trim();
      return `\\sqrt${converted.length > 0 ? `[${converted}]` : ''}{${part('m:e')}}`;
    }
    case 'm:func': {
      const functionName = part('m:fName').trim();
      const command = LATEX_FUNCTIONS.has(functionName)
        ? `\\${functionName}`
        : functionName;
      return `${command} ${part('m:e')}`;
    }
    case 'm:bar':
      return ommlPropertyValue(children, 'm:barPr', 'm:pos') === 'bot'
        ? `\\underline{${part('m:e')}}`
        : `\\bar{${part('m:e')}}`;
    case 'm:acc': {
      const accent = ommlPropertyValue(children, 'm:accPr', 'm:chr');
      const command =
        accent === undefined ? '\\hat' : (ACCENT_COMMANDS[accent] ?? '\\hat');
      return `${command}{${part('m:e')}}`;
    }
    case 'm:limLow':
      if (/^\\(?:lim|max|min|sup|inf|det|gcd)$/.test(part('m:e'))) {
        return `${part('m:e')}_{${part('m:lim')}} `;
      }
      return `\\underset{${part('m:lim')}}{${part('m:e')}}`;
    case 'm:limUpp':
      return `\\overset{${part('m:lim')}}{${part('m:e')}}`;
    case 'm:m':
      return `\\begin{matrix}${children
        .filter((child) => child.name === 'm:mr')
        .map((row) =>
          xmlChildren(row.inner)
            .filter((cell) => cell.name === 'm:e')
            .map((cell) => convertOmmlChildren(cell.inner).trim())
            .join(' & '),
        )
        .join(' \\\\ ')}\\end{matrix}`;
    default:
      // Property elements are formatting only; everything else (m:oMath, m:r,
      // m:e, w:ins, …) is a transparent wrapper around more math.
      return name.endsWith('Pr') ? '' : convertOmmlChildren(inner);
  }
};

export const ommlToLatex = (mathXml: string): string =>
  convertOmmlChildren(mathXml)
    .replace(/[ \t\r\n]+/g, ' ')
    .trim();
