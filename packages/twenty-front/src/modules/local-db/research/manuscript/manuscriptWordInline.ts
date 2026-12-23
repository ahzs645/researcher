// The text of one Word paragraph or cell, with the formatting that carries
// meaning: bold, italics, raised and lowered text, links and equations.

import {
  isInlineMathBody,
  protectMarkdownMath,
} from './manuscriptMathProtection';
import { ommlToLatex } from './manuscriptOmml';
import { wrapManuscriptScript } from './manuscriptScripts';
import { decodeXml, findXmlElementEnd } from './manuscriptXml';

export type WordCharacterStyle = { bold: boolean; italic: boolean };

export type WordInlineContext = {
  hyperlinkByRelationshipId?: Record<string, string>;
  characterStyles?: Record<string, WordCharacterStyle>;
};

type WordTextStyle = {
  bold: boolean;
  italic: boolean;
  script?: 'SUPERSCRIPT' | 'SUBSCRIPT';
  href?: string;
};

export type WordInlinePiece =
  | ({ kind: 'text'; text: string } & WordTextStyle)
  | { kind: 'math'; latex: string; isDisplay: boolean };

type TextPiece = Extract<WordInlinePiece, { kind: 'text' }>;

// How much of the formatting the place it goes to can hold.
//  - markdown: running prose.
//  - caption: a caption or a table cell, which print no emphasis.
//  - heading: a name, shown in lists as plain text.
//  - plain: a reference entry, read back by the citation parser.
export type WordInlineMode = 'markdown' | 'caption' | 'heading' | 'plain';

const INLINE_TAG = /<(\/?)([A-Za-z][\w.:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g;

// Word's Symbol font keeps Greek and operators under Latin codes.
const SYMBOL_LETTERS: Record<string, string> = Object.fromEntries([
  ...[...'abcdefghijklmnopqrstuvwxyz'].map((letter, index) => [
    letter,
    [...'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'][index],
  ]),
  ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter, index) => [
    letter,
    [...'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'][index],
  ]),
]);
const SYMBOL_CODES: Record<number, string> = {
  0x2d: '−',
  0xa3: '≤',
  0xa5: '∞',
  0xae: '→',
  0xb0: '°',
  0xb1: '±',
  0xb3: '≥',
  0xb4: '×',
  0xb5: '∝',
  0xb7: '•',
  0xb8: '÷',
  0xb9: '≠',
  0xba: '≡',
  0xbb: '≈',
  0xd6: '√',
  0xd7: '⋅',
};

const attribute = (attributes: string, name: string): string | undefined => {
  const value = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1];
  return value === undefined ? undefined : decodeXml(value);
};

const symbolText = (attributes: string): string => {
  const code = parseInt(attribute(attributes, 'w:char') ?? '', 16);
  if (!Number.isFinite(code)) return '';
  // Symbol fonts sit in the private-use block at F000.
  const isPrivate = code >= 0xf000 && code <= 0xf0ff;
  const own = isPrivate ? code - 0xf000 : code;
  if (/^symbol$/i.test(attribute(attributes, 'w:font') ?? '')) {
    return (
      SYMBOL_LETTERS[String.fromCharCode(own)] ??
      SYMBOL_CODES[own] ??
      (own < 0x80 ? String.fromCharCode(own) : '□')
    );
  }
  return isPrivate ? '□' : String.fromCodePoint(code);
};

// `<w:b/>` switches on, `<w:b w:val="0"/>` off, nothing leaves it to the style.
const toggled = (properties: string, name: string): boolean | undefined => {
  const tag = new RegExp(`<w:${name}(?=[\\s/>])[^>]*>`).exec(properties)?.[0];
  if (tag === undefined) return undefined;
  return !/w:val="(?:0|false|off|none)"/.test(tag);
};

const runStyle = (
  runXml: string,
  context: WordInlineContext,
): WordTextStyle => {
  const properties = /<w:rPr\b[\s\S]*?<\/w:rPr>/.exec(runXml)?.[0] ?? '';
  // What the run looked like before a tracked formatting change.
  const current = properties.replace(
    /<w:rPrChange\b[\s\S]*?<\/w:rPrChange>/g,
    '',
  );
  const styleId = /<w:rStyle\b[^>]*w:val="([^"]*)"/.exec(current)?.[1] ?? '';
  const inherited = context.characterStyles?.[styleId];
  const alignment = /<w:vertAlign\b[^>]*w:val="([^"]*)"/.exec(current)?.[1];
  return {
    bold: toggled(current, 'b') ?? inherited?.bold ?? false,
    italic: toggled(current, 'i') ?? inherited?.italic ?? false,
    ...(alignment === 'superscript'
      ? { script: 'SUPERSCRIPT' as const }
      : alignment === 'subscript'
        ? { script: 'SUBSCRIPT' as const }
        : {}),
  };
};

const FIELD_LINK = /^\s*HYPERLINK\s+(?!\\l)"([^"]+)"/i;

const isWebAddress = (href: string | undefined): href is string =>
  href !== undefined && /^(?:https?:|mailto:|ftp:)/i.test(href);

const isSameStyle = (first: WordTextStyle, second: WordTextStyle): boolean =>
  first.bold === second.bold &&
  first.italic === second.italic &&
  first.script === second.script &&
  first.href === second.href;

const mergeText = (pieces: WordInlinePiece[]): WordInlinePiece[] => {
  const merged: WordInlinePiece[] = [];
  pieces.forEach((piece, index) => {
    const previous = merged[merged.length - 1];
    if (piece.kind !== 'text' || previous?.kind !== 'text') {
      merged.push({ ...piece });
      return;
    }
    // A space between two bold words is often left unformatted.
    const next = pieces[index + 1];
    const isJoiningSpace =
      piece.text.trim().length === 0 &&
      !piece.text.includes('\n') &&
      next?.kind === 'text' &&
      isSameStyle(previous, next);
    if (isJoiningSpace || isSameStyle(previous, piece)) {
      previous.text += piece.text;
    } else {
      merged.push({ ...piece });
    }
  });
  return merged;
};

export const wordInlinePieces = (
  xml: string,
  context: WordInlineContext = {},
): WordInlinePiece[] => {
  const pieces: WordInlinePiece[] = [];
  const links: (string | undefined)[] = [];
  const fields: { instruction: string; isResult: boolean }[] = [];
  let style: WordTextStyle = { bold: false, italic: false };
  let hasParagraph = false;

  const pushText = (text: string) => {
    if (text.length === 0) return;
    const href = [
      ...links,
      ...fields
        .filter(({ isResult }) => isResult)
        .map(({ instruction }) => FIELD_LINK.exec(instruction)?.[1]),
    ].find(isWebAddress);
    pieces.push({
      kind: 'text',
      text,
      ...style,
      ...(href === undefined ? {} : { href }),
    });
  };

  INLINE_TAG.lastIndex = 0;
  let cursor = 0;
  while (cursor < xml.length) {
    INLINE_TAG.lastIndex = cursor;
    const match = INLINE_TAG.exec(xml);
    if (match === null) break;
    cursor = INLINE_TAG.lastIndex;
    const [, closing, name, attributes, selfClosing] = match;
    if (closing === '/') {
      if (name === 'w:hyperlink' || name === 'w:fldSimple') links.pop();
      if (name === 'w:r') style = { bold: false, italic: false };
      continue;
    }
    const isEmpty = selfClosing === '/';
    const readElement = (): string => {
      if (isEmpty) return '';
      const { inner, end } = findXmlElementEnd(xml, name, cursor);
      cursor = end;
      return inner;
    };
    switch (name) {
      // Paragraph properties hold tab *stops* and list settings: layout.
      case 'w:pPr':
      case 'w:tcPr':
      case 'w:rPr':
        readElement();
        break;
      case 'w:p':
        if (hasParagraph) pushText('\n');
        hasParagraph = true;
        break;
      case 'w:r':
        style = isEmpty
          ? style
          : runStyle(
              // Up to its own text: a text box inside a run has runs too.
              xml.slice(cursor, findXmlElementEnd(xml, name, cursor).end),
              context,
            );
        break;
      case 'w:hyperlink':
        if (!isEmpty) {
          links.push(
            context.hyperlinkByRelationshipId?.[
              attribute(attributes, 'r:id') ?? ''
            ],
          );
        }
        break;
      case 'w:fldSimple':
        if (!isEmpty) {
          links.push(
            FIELD_LINK.exec(attribute(attributes, 'w:instr') ?? '')?.[1],
          );
        }
        break;
      case 'w:fldChar': {
        const type = attribute(attributes, 'w:fldCharType');
        const field = fields[fields.length - 1];
        if (type === 'begin') fields.push({ instruction: '', isResult: false });
        else if (type === 'separate' && field !== undefined) {
          field.isResult = true;
        } else if (type === 'end') fields.pop();
        break;
      }
      case 'w:instrText': {
        const field = fields[fields.length - 1];
        const instruction = decodeXml(readElement());
        if (field !== undefined) field.instruction += instruction;
        break;
      }
      case 'w:t':
        pushText(decodeXml(readElement()));
        break;
      case 'w:tab':
        pushText('\t');
        break;
      case 'w:br':
      case 'w:cr':
        pushText('\n');
        break;
      case 'w:noBreakHyphen':
        pushText('\u2011');
        break;
      case 'w:sym':
        pushText(symbolText(attributes));
        break;
      case 'm:oMathPara':
      case 'm:oMath': {
        const inner = readElement();
        const formulas =
          name === 'm:oMath'
            ? [inner]
            : [
                ...inner.matchAll(
                  /<m:oMath(?:\s[^>]*)?>([\s\S]*?)<\/m:oMath>/g,
                ),
              ].map((formula) => formula[1]);
        for (const formula of formulas) {
          const latex = ommlToLatex(formula);
          if (latex.length > 0) {
            pieces.push({
              kind: 'math',
              latex,
              isDisplay: name === 'm:oMathPara',
            });
          }
        }
        break;
      }
      default:
        break;
    }
  }
  return mergeText(pieces);
};

export const wordPlainText = (pieces: WordInlinePiece[]): string =>
  pieces.map((piece) => (piece.kind === 'text' ? piece.text : '')).join('');

// ── Markdown out ───────────────────────────────────────────────────────────

const escapeMatches = (text: string, pattern: RegExp, sign: string): string =>
  text.replace(pattern, (match) => match.replaceAll(sign, `\\${sign}`));

// Escape only what Markdown would act on: "p < 0.05*" stays as typed, while
// "*n* = 3 filters" typed with real asterisks would turn italic.
const createEscaper = (
  wholeText: string,
  mode: WordInlineMode,
): ((text: string) => string) => {
  if (mode === 'plain') return (text) => text;
  let hasMoney = false;
  protectMarkdownMath(wholeText, (source) => {
    // Someone who typed `$\tau$` in Word meant the formula.
    if (!/[\\^_]/.test(source)) hasMoney = true;
    return source;
  });
  return (text) => {
    let escaped = hasMoney ? text.replaceAll('$', '\\$') : text;
    if (mode !== 'markdown') return escaped;
    escaped = escapeMatches(
      escaped,
      /(?<![\\\p{L}\p{N}_])_{1,3}[^\s_](?:[^_\n]*[^\s_])?_{1,3}(?![\p{L}\p{N}_])/gu,
      '_',
    );
    escaped = escapeMatches(
      escaped,
      /\*{1,3}[^\s*](?:[^*\n]*[^\s*])?\*{1,3}/g,
      '*',
    );
    return escaped.replace(/`/g, '\\`').replace(/^(#{1,6})(?=\s)/gm, '\\$1');
  };
};

const scriptText = (
  text: string,
  script: WordTextStyle['script'],
  mode: WordInlineMode,
): string => {
  if (script === undefined || text.trim().length === 0) return text;
  if (mode === 'plain') return text;
  if (mode === 'heading') return wrapManuscriptScript(text, script);
  const tag = script === 'SUPERSCRIPT' ? 'sup' : 'sub';
  return `<${tag}>${text}</${tag}>`;
};

const PUNCTUATION = /[^\s\p{L}\p{N}]/u;

// Emphasis marks only work against the right neighbours: not beside a space on
// the inside, and not with punctuation inside and a letter outside.
const emphasize = (
  text: string,
  marker: string,
  before: string,
  after: string,
): string => {
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [
    '',
    '',
    text,
    '',
  ];
  if (core.length === 0) return text;
  let start = 0;
  let end = core.length;
  const touches = (neighbour: string): boolean =>
    neighbour.length > 0 &&
    !/\s/.test(neighbour) &&
    !PUNCTUATION.test(neighbour);
  const beforeCore = lead.length > 0 ? ' ' : before;
  const afterCore = trail.length > 0 ? ' ' : after;
  while (end > start && touches(afterCore) && PUNCTUATION.test(core[end - 1])) {
    end -= 1;
    if (!PUNCTUATION.test(core[end - 1] ?? '')) break;
  }
  while (start < end && touches(beforeCore) && PUNCTUATION.test(core[start])) {
    start += 1;
    if (!PUNCTUATION.test(core[start] ?? '')) break;
  }
  if (start >= end) return text;
  return [
    lead,
    core.slice(0, start),
    marker,
    core.slice(start, end),
    marker,
    core.slice(end),
    trail,
  ].join('');
};

const emphasisMarker = (style: WordTextStyle): string =>
  style.bold && style.italic
    ? '***'
    : style.bold
      ? '**'
      : style.italic
        ? '*'
        : '';

// Consecutive pieces that share bold, italics and link, whatever their script.
const groupByEmphasis = (pieces: TextPiece[]): TextPiece[][] => {
  const groups: TextPiece[][] = [];
  for (const piece of pieces) {
    const group = groups[groups.length - 1];
    if (
      group !== undefined &&
      isSameStyle(
        { ...group[0], script: undefined },
        { ...piece, script: undefined },
      )
    ) {
      group.push(piece);
    } else {
      groups.push([piece]);
    }
  }
  return groups;
};

const renderText = (
  pieces: TextPiece[],
  mode: WordInlineMode,
  escape: (text: string) => string,
): string => {
  const groups = groupByEmphasis(pieces);
  let output = '';
  groups.forEach((group, groupIndex) => {
    const { href } = group[0];
    const marker = mode === 'markdown' ? emphasisMarker(group[0]) : '';
    const before = output.slice(-1);
    const after = groups[groupIndex + 1]?.[0].text[0] ?? '';
    const isWholeGroup =
      group[0].script === undefined &&
      group[group.length - 1].script === undefined;
    let text: string;
    if (marker.length === 0 || isWholeGroup) {
      const content = group
        .map((piece) => scriptText(escape(piece.text), piece.script, mode))
        .join('');
      // Emphasis cannot run across a line break.
      text =
        marker.length === 0
          ? content
          : content
              .split(/(\n)/)
              .map((line, index, lines) =>
                emphasize(
                  line,
                  marker,
                  index === 0 ? before : '',
                  index === lines.length - 1 ? after : '',
                ),
              )
              .join('');
    } else {
      text = group
        .map((piece, index) => {
          const content = escape(piece.text);
          return piece.script === undefined
            ? emphasize(
                content,
                marker,
                index === 0 ? before : '>',
                index === group.length - 1 ? after : '<',
              )
            : scriptText(
                emphasize(content, marker, '', ''),
                piece.script,
                mode,
              );
        })
        .join('');
    }
    if (mode === 'markdown' && href !== undefined && text.trim().length > 0) {
      const label = group
        .map((piece) => piece.text)
        .join('')
        .trim();
      const isBareAddress =
        label === href || `mailto:${label}` === href || `${label}/` === href;
      if (!isBareAddress) {
        const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
        const target = /[()\s]/.test(href) ? `<${href}>` : href;
        text = `${lead}[${core.replace(/\s*\n\s*/g, ' ')}](${target})${trail}`;
      }
    }
    output += text;
  });
  return output;
};

export const wordInlineMarkdown = (
  pieces: WordInlinePiece[],
  mode: WordInlineMode,
): string => {
  const escape = createEscaper(wordPlainText(pieces), mode);
  let output = '';
  let buffer: TextPiece[] = [];
  const flush = () => {
    output += renderText(buffer, mode, escape);
    buffer = [];
  };
  pieces.forEach((piece, index) => {
    if (piece.kind === 'text') {
      buffer.push(piece);
      return;
    }
    flush();
    if (piece.isDisplay && mode === 'markdown') {
      output = `${output.trimEnd()}\n\n$$${piece.latex}$$\n\n`;
      return;
    }
    const next = pieces[index + 1];
    const nextCharacter = next?.kind === 'text' ? next.text[0] : '';
    // `$\tau$5` would not read as maths again.
    const gap = isInlineMathBody(piece.latex, nextCharacter) ? '' : ' ';
    output += `$${piece.latex}$${gap}`;
  });
  flush();
  return output;
};
