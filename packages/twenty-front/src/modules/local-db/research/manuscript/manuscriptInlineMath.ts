import {
  isItalicMathText,
  parseLatexMath,
  type LatexMathNode,
} from './manuscriptLatexMath';
import { protectMarkdownMath } from './manuscriptMathProtection';
import {
  manuscriptScriptSegments,
  wrapManuscriptScript,
  type ManuscriptScriptPosition,
} from './manuscriptScripts';

// Inline maths on its way to Word and PDF.
//
// A caption, a table cell and a heading all reach the exporters as one string,
// so `$\tau$` travels inside it between two characters nobody types, the way
// superscripts already do (see manuscriptScripts). The exporter splits the
// string again and draws each piece: a real equation in Word, raised and
// slanted runs in PDF.
const MATH_START = '\u2061';
const MATH_END = '\u2064';
const MATH_RUN = /\u2061([^\u2064]*)\u2064/g;

const SCRIPT_TAG = /<(sup|sub)>([^<>]*)<\/\1>/gi;
// Pandoc's own form, `EC^b^` and `CO~2~`: closed again without a space, and
// attached to the word before it.
export const PANDOC_SCRIPT =
  /(?<=[\p{L}\p{N})\]])(?:\^([^\s^~$]{1,16})\^|~([^\s^~$]{1,16})~(?!~))/gu;

export const wrapInlineMath = (latex: string): string =>
  `${MATH_START}${latex}${MATH_END}`;

export const hasInlineMarkup = (value: string): boolean =>
  /[\u200B-\u200D\u2060\u2061\u2064]/.test(value);

// `<sup>` and `<sub>` are how the editor stores raised and lowered text. For
// text whose maths is already out of the way: `x^2+y^2` is not a superscript.
export const markScriptTags = (value: string): string =>
  value
    .replace(SCRIPT_TAG, (_match, tag: string, body: string) =>
      wrapManuscriptScript(
        body,
        tag.toLowerCase() === 'sup' ? 'SUPERSCRIPT' : 'SUBSCRIPT',
      ),
    )
    .replace(PANDOC_SCRIPT, (_match, raised?: string, lowered?: string) =>
      raised === undefined
        ? wrapManuscriptScript(lowered ?? '', 'SUBSCRIPT')
        : wrapManuscriptScript(raised, 'SUPERSCRIPT'),
    );

const RAISED_CHARACTERS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';
const RAISED_AS = '0123456789+−';

// `cm⁻²` typed with Unicode's own superscripts: fonts often have the digit but
// not the minus, which then comes from another font at another height. The
// whole exponent is raised as ordinary characters instead.
export const raiseUnicodeExponents = (value: string): string =>
  value.replace(/[⁰¹²³⁴-⁹⁺⁻]*[⁺⁻][⁰¹²³⁴-⁹⁺⁻]*/g, (exponent) =>
    wrapManuscriptScript(
      [...exponent]
        .map((character) => RAISED_AS[RAISED_CHARACTERS.indexOf(character)])
        .join(''),
      'SUPERSCRIPT',
    ),
  );

const SCRIPT_MARKER = /[\u200B-\u200D\u2060]/g;

// Markdown can end a run in the middle of a superscript (`<sup>**a**</sup>`).
// Each run then closes what it leaves open and the next one opens it again.
export const carryScriptsAcrossRuns = (
  prepare: (text: string) => string = (text) => text,
): ((text: string) => string) => {
  let open = '';
  return (text) => {
    const value = open + prepare(text);
    const last = value.match(SCRIPT_MARKER)?.pop();
    open = last === '\u200B' || last === '\u200D' ? last : '';
    return open === ''
      ? value
      : value + (open === '\u200B' ? '\u200C' : '\u2060');
  };
};

const isDisplayMath = (source: string): boolean => source.startsWith('$$');

// For a string that is not read as Markdown: a caption, cell, heading or title.
export const markInlineText = (value: string): string =>
  protectMarkdownMath(value, (source) =>
    wrapInlineMath(
      isDisplayMath(source) ? source.slice(2, -2).trim() : source.slice(1, -1),
    ),
  )
    .split(/(\u2061[^\u2064]*\u2064)/)
    .map((part, index) =>
      index % 2 === 1 ? part : markScriptTags(part).replaceAll('\\$', '$'),
    )
    .join('');

export type ManuscriptInlineSegment =
  | { kind: 'text'; text: string; position: ManuscriptScriptPosition }
  | { kind: 'math'; latex: string };

export const manuscriptInlineSegments = (
  value: string,
): ManuscriptInlineSegment[] => {
  const segments: ManuscriptInlineSegment[] = [];
  const pushText = (part: string) =>
    segments.push(
      ...manuscriptScriptSegments(part).map((segment) => ({
        kind: 'text' as const,
        ...segment,
      })),
    );
  let cursor = 0;
  for (const match of value.matchAll(MATH_RUN)) {
    pushText(value.slice(cursor, match.index));
    segments.push({ kind: 'math', latex: match[1] });
    cursor = match.index + match[0].length;
  }
  pushText(value.slice(cursor));
  return segments;
};

export type InlineMathRun = {
  text: string;
  italic: boolean;
  bold: boolean;
  position: ManuscriptScriptPosition;
};

// Operators LaTeX sets with space either side of them when they join two terms.
const SPACED_OPERATORS = /^[=≈≠≡≤≥<>∼≃≅∝≪≫≲≳∈→←⇒×·±∓+−÷∩∪]$/;

const needsBrackets = (runs: InlineMathRun[]): boolean =>
  runs.some(
    (run) => run.position === 'BASELINE' && /[=+−×·/\s]/.test(run.text),
  );

const mathRuns = (
  nodes: LatexMathNode[],
  position: ManuscriptScriptPosition,
): InlineMathRun[] => {
  const runs: InlineMathRun[] = [];
  const plain = (text: string): InlineMathRun => ({
    text,
    italic: false,
    bold: false,
    position,
  });
  const bracketed = (body: LatexMathNode[]): InlineMathRun[] => {
    const inner = mathRuns(body, position);
    return needsBrackets(inner) ? [plain('('), ...inner, plain(')')] : inner;
  };
  nodes.forEach((node, index) => {
    switch (node.kind) {
      case 'text': {
        const previous = nodes[index - 1];
        const isJoined =
          position === 'BASELINE' &&
          SPACED_OPERATORS.test(node.text) &&
          previous !== undefined &&
          index < nodes.length - 1 &&
          !(
            previous.kind === 'text' &&
            (SPACED_OPERATORS.test(previous.text) ||
              /^[([,]$/.test(previous.text))
          );
        // No-break, so a line never starts with "= 3".
        runs.push({
          ...plain(isJoined ? `\u00a0${node.text}\u00a0` : node.text),
          italic: isItalicMathText(node.text, node.style),
          bold: node.style === 'bold' || node.style === 'boldItalic',
        });
        return;
      }
      case 'space':
        if (node.explicit) runs.push(plain('\u00a0'));
        return;
      case 'fraction':
        runs.push(
          ...bracketed(node.numerator),
          plain('/'),
          ...bracketed(node.denominator),
        );
        return;
      case 'radical':
        if (node.degree !== undefined) {
          runs.push(...mathRuns(node.degree, 'SUPERSCRIPT'));
        }
        runs.push(plain('√'), ...bracketed(node.body));
        return;
      case 'script':
        runs.push(...mathRuns(node.base, position));
        // A script of a script has nowhere lower to go in a line of prose, so
        // it stays on its parent's level.
        for (const [body, level] of [
          [node.sub, 'SUBSCRIPT'],
          [node.sup, 'SUPERSCRIPT'],
        ] as const) {
          if (body !== undefined) {
            runs.push(
              ...mathRuns(body, position === 'BASELINE' ? level : position),
            );
          }
        }
        return;
      case 'nary':
        runs.push(
          plain(node.symbol),
          ...mathRuns(
            node.sub ?? [],
            position === 'BASELINE' ? 'SUBSCRIPT' : position,
          ),
          ...mathRuns(
            node.sup ?? [],
            position === 'BASELINE' ? 'SUPERSCRIPT' : position,
          ),
          plain('\u00a0'),
          ...mathRuns(node.body, position),
        );
        return;
      case 'accent':
        runs.push(
          ...mathRuns(node.body, position).map((run) => ({
            ...run,
            text: [...run.text]
              .map((character) => `${character}${node.accent}`)
              .join('')
              .normalize('NFC'),
          })),
        );
        return;
      case 'delimited':
        runs.push(
          plain(node.open),
          ...mathRuns(node.body, position),
          plain(node.close),
        );
        return;
      case 'limit':
        runs.push(
          ...mathRuns(node.base, position),
          ...mathRuns(node.under ?? [], 'SUBSCRIPT'),
          ...mathRuns(node.over ?? [], 'SUPERSCRIPT'),
        );
        return;
      case 'rows':
        node.rows.forEach((row, rowIndex) => {
          if (rowIndex > 0) runs.push(plain('; '));
          row.forEach((cell, cellIndex) => {
            if (cellIndex > 0) runs.push(plain(' '));
            runs.push(...mathRuns(cell, position));
          });
        });
        return;
    }
  });
  return runs;
};

const isSameLook = (first: InlineMathRun, second: InlineMathRun): boolean =>
  first.italic === second.italic &&
  first.bold === second.bold &&
  first.position === second.position;

// One line of maths as styled runs, for a renderer that cannot place an
// equation inside a paragraph.
export const latexToInlineRuns = (latex: string): InlineMathRun[] =>
  mathRuns(parseLatexMath(latex), 'BASELINE')
    .filter((run) => run.text.length > 0)
    .reduce<InlineMathRun[]>((merged, run) => {
      const last = merged[merged.length - 1];
      if (last !== undefined && isSameLook(last, run)) last.text += run.text;
      else merged.push({ ...run });
      return merged;
    }, []);

// Readable characters only: for image descriptions and document properties.
export const inlineMarkupToPlainText = (value: string): string =>
  manuscriptInlineSegments(value)
    .map((segment) =>
      segment.kind === 'text'
        ? segment.text
        : latexToInlineRuns(segment.latex)
            .map((run) => run.text)
            .join(''),
    )
    .join('');
