import { PANDOC_SCRIPT } from './manuscriptInlineMath';
import {
  createMathProtection,
  protectMarkdownMath,
  type MarkdownReplacement,
} from './manuscriptMathProtection';
import {
  manuscriptNoteAt,
  manuscriptNoteToMarkdown,
  type ManuscriptNoteMatch,
} from './manuscriptNotes';

import {
  CITATION_TOKEN,
  citationClusterToToken,
  emptyCitationItem,
  isNarrativeCluster,
  type KnownCitationKeys,
  narrativeCitationAt,
  parseCitationClusterToken,
  type CitationClusterItem,
} from './manuscriptCitationTokens';

import {
  namedValueToken,
  namedValueTokenAt,
} from '@/local-db/research/paper-text/fillNamedValues';
import {
  OPTION_CLOSE,
  OPTION_WITH,
  type OptionToken,
  optionOpenMarker,
  optionTokenAt,
} from '@/local-db/research/optional-passages/optionalPassages';

export type { CitationClusterItem };

type JsonRecord = Record<string, unknown>;

type MarkdownEditor<TBlock> = {
  tryParseMarkdownToBlocks: (markdown: string) => TBlock[];
  blocksToMarkdownLossy: (blocks: TBlock[]) => string;
};

export type ManuscriptInlineNode =
  | { type: 'inlineEquation'; props: { latex: string }; content?: undefined }
  | { type: 'citation'; props: { citationKey: string }; content?: undefined }
  | { type: 'crossRef'; props: { refKey: string }; content?: undefined }
  | { type: 'note'; props: { text: string }; content?: undefined }
  | {
      type: 'namedValue';
      props: { name: string; bold: boolean; italic: boolean };
      content?: undefined;
    }
  | {
      type: 'optionMark';
      props: { kind: OptionToken['kind']; group: string; passage: string };
      content?: undefined;
    };

// A citation cluster (`[@a; @b]`) is one semantic unit: the formatter renders it
// as a single "(A, 2017; B, 2020)" label, so it must stay one inline node. But
// BlockNote inline props are primitives, so the cluster's keys travel joined by
// this separator inside the single `citationKey` prop.
const CITATION_KEY_SEPARATOR = '; ';
const STRUCTURED_CITATION_PREFIX = '__citation_cluster__:';

const isCitationClusterItem = (value: unknown): value is CitationClusterItem =>
  isJsonRecord(value) &&
  typeof value.citationKey === 'string' &&
  typeof value.locator === 'string' &&
  typeof value.prefix === 'string' &&
  typeof value.suffix === 'string' &&
  typeof value.suppressAuthor === 'boolean';

export const citationClusterFromProp = (
  citationKey: string,
): CitationClusterItem[] => {
  if (citationKey.startsWith(STRUCTURED_CITATION_PREFIX)) {
    try {
      const parsed: unknown = JSON.parse(
        citationKey.slice(STRUCTURED_CITATION_PREFIX.length),
      );
      if (Array.isArray(parsed) && parsed.every(isCitationClusterItem)) {
        return parsed.filter((item) => item.citationKey.trim().length > 0);
      }
    } catch {
      // Fall through to the legacy key parser so malformed data stays editable.
    }
  }
  return citationKey
    .split(';')
    .map((part) => part.trim().replace(/^@/, ''))
    .filter((part) => part.length > 0)
    .map(emptyCitationItem);
};

export const citationKeysFromProp = (citationKey: string): string[] =>
  citationClusterFromProp(citationKey).map((item) => item.citationKey);

export const citationKeysToProp = (keys: string[]): string =>
  keys.join(CITATION_KEY_SEPARATOR);

export const citationClusterToProp = (items: CitationClusterItem[]): string => {
  const isNarrative = isNarrativeCluster(items);
  const normalized = items
    .map((item) => ({
      citationKey: item.citationKey.trim().replace(/^@/, ''),
      locator: item.locator.trim(),
      prefix: item.prefix.trim(),
      suffix: item.suffix.trim(),
      suppressAuthor: item.suppressAuthor,
      ...(isNarrative ? { isNarrative } : {}),
    }))
    .filter((item) => item.citationKey.length > 0);
  const hasMetadata = normalized.some(
    (item) =>
      isNarrative ||
      item.locator.length > 0 ||
      item.prefix.length > 0 ||
      item.suffix.length > 0 ||
      item.suppressAuthor,
  );
  return hasMetadata
    ? `${STRUCTURED_CITATION_PREFIX}${JSON.stringify(normalized)}`
    : citationKeysToProp(normalized.map((item) => item.citationKey));
};

export const citationTokenFromProp = (citationKey: string): string =>
  citationClusterToToken(citationClusterFromProp(citationKey));

// BlockNote removes Markdown escapes while parsing. Keep their provenance in
// the editable text with an invisible separator, then restore the backslash
// after serialization so an unrelated edit cannot activate a literal token.
const ESCAPED_TOKEN_MARKER = '\u2063';

const isJsonRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isUnescaped = (text: string, index: number): boolean => {
  let slashCount = 0;
  for (
    let cursor = index - 1;
    cursor >= 0 && text[cursor] === '\\';
    cursor -= 1
  ) {
    slashCount += 1;
  }
  return slashCount % 2 === 0;
};

const findInlineEquationEnd = (text: string, start: number): number => {
  if (
    text[start] !== '$' ||
    text[start + 1] === '$' ||
    /\s/.test(text[start + 1] ?? '') ||
    !isUnescaped(text, start)
  ) {
    return -1;
  }

  for (let cursor = start + 1; cursor < text.length; cursor += 1) {
    const character = text[cursor];
    if (character === '\n' || character === '\r') return -1;
    if (
      character === '$' &&
      text[cursor + 1] !== '$' &&
      !/\s/.test(text[cursor - 1] ?? '') &&
      isUnescaped(text, cursor)
    ) {
      return cursor;
    }
  }
  return -1;
};

// Superscript and subscript reach the page as `<sup>` and `<sub>`, which the
// editor's Markdown parser deletes together with their meaning. They cross the
// parser as private-use characters and become text styles on the other side.
type ScriptStyle = 'superscript' | 'subscript';

const SCRIPT_MARKERS: Record<
  string,
  { style: ScriptStyle; opens: boolean; tag: string }
> = {
  '\uE0B0': { style: 'superscript', opens: true, tag: '<sup>' },
  '\uE0B1': { style: 'superscript', opens: false, tag: '</sup>' },
  '\uE0B2': { style: 'subscript', opens: true, tag: '<sub>' },
  '\uE0B3': { style: 'subscript', opens: false, tag: '</sub>' },
};
const SCRIPT_MARKER = /[\uE0B0-\uE0B3]/;
const SCRIPT_MARKERS_ALL = /[\uE0B0-\uE0B3]/g;
const SCRIPT_ELEMENT =
  /^<(sup|sub)>((?:(?!<\/?(?:sup|sub)>|\n[ \t]*\n)[\s\S])+)<\/\1>/i;
const PANDOC_SCRIPT_AT = new RegExp(PANDOC_SCRIPT.source, 'uy');

const markScript = (text: string, style: ScriptStyle): string =>
  style === 'superscript' ? `\uE0B0${text}\uE0B1` : `\uE0B2${text}\uE0B3`;

const scriptReplacementAt = (
  source: string,
  index: number,
): MarkdownReplacement | undefined => {
  if (source[index] === '<') {
    const match = SCRIPT_ELEMENT.exec(source.slice(index));
    if (match === null) return undefined;
    return {
      text: markScript(
        match[2],
        match[1].toLowerCase() === 'sup' ? 'superscript' : 'subscript',
      ),
      length: match[0].length,
    };
  }
  if (source[index] !== '^' && source[index] !== '~') return undefined;
  PANDOC_SCRIPT_AT.lastIndex = index;
  const match = PANDOC_SCRIPT_AT.exec(source);
  if (match === null) return undefined;
  return {
    text:
      match[1] === undefined
        ? markScript(match[2], 'subscript')
        : markScript(match[1], 'superscript'),
    length: match[0].length,
  };
};

// Split marked text into runs that carry the style. A superscript can span
// runs (`<sup>a *b*</sup>`), so the open style is kept between them.
const createScriptSplitter = () => {
  let open: ScriptStyle | undefined;
  return (node: JsonRecord): JsonRecord[] => {
    const text = String(node.text);
    if (open === undefined && !SCRIPT_MARKER.test(text)) return [node];
    const runs: JsonRecord[] = [];
    let buffer = '';
    const flush = () => {
      if (buffer.length === 0) return;
      const styles = isJsonRecord(node.styles) ? node.styles : {};
      runs.push({
        ...node,
        text: buffer,
        styles: open === undefined ? styles : { ...styles, [open]: true },
      });
      buffer = '';
    };
    for (const character of text) {
      const marker = SCRIPT_MARKERS[character];
      if (marker === undefined) {
        buffer += character;
        continue;
      }
      flush();
      open = marker.opens ? marker.style : undefined;
    }
    flush();
    return runs;
  };
};

const scriptStyleToMarkers = (node: JsonRecord): JsonRecord => {
  if (!isJsonRecord(node.styles) || typeof node.text !== 'string') return node;
  const { superscript, subscript, ...styles } = node.styles;
  if (superscript !== true && subscript !== true) return node;
  return {
    ...node,
    styles,
    text: markScript(
      node.text,
      superscript === true ? 'superscript' : 'subscript',
    ),
  };
};

// The markers around stashed HTML look like notes and are not.
const editorNoteAt = (
  source: string,
  index: number,
): ManuscriptNoteMatch | undefined => {
  const note = manuscriptNoteAt(source, index);
  return note?.source === RAW_BLOCK_SENTINEL || note?.source === RAW_BLOCK_END
    ? undefined
    : note;
};

// A number of the paper, or a mark of an optional passage.
const paperTokenAt = (
  text: string,
  start: number,
): { source: string; node: ManuscriptInlineNode } | undefined => {
  const value = namedValueTokenAt(text, start);
  if (value !== undefined) {
    return {
      source: value.source,
      node: {
        type: 'namedValue',
        props: { name: value.name, bold: false, italic: false },
      },
    };
  }
  const mark = optionTokenAt(text, start);
  return mark === undefined
    ? undefined
    : {
        source: mark.source,
        node: {
          type: 'optionMark',
          props: {
            kind: mark.kind,
            group: mark.kind === 'open' ? mark.group : '',
            passage: mark.kind === 'open' ? mark.passage : '',
          },
        },
      };
};

const optionMarkText = (props: JsonRecord): string =>
  props.kind === 'open'
    ? optionOpenMarker(String(props.group), String(props.passage))
    : props.kind === 'with'
      ? OPTION_WITH
      : OPTION_CLOSE;

const nextToken = (
  text: string,
  start: number,
  knownKeys: KnownCitationKeys | undefined,
): { end: number; node: ManuscriptInlineNode } | undefined => {
  if (!isUnescaped(text, start) || text[start - 1] === ESCAPED_TOKEN_MARKER) {
    return undefined;
  }

  const paperToken = paperTokenAt(text, start);
  if (paperToken !== undefined) {
    return { end: start + paperToken.source.length, node: paperToken.node };
  }

  if (text[start] === '[') {
    const match = CITATION_TOKEN.exec(text.slice(start));
    if (match !== null) {
      const cluster = parseCitationClusterToken(match[0]);
      if (cluster.length === 0) return undefined;
      return {
        end: start + match[0].length,
        node: {
          type: 'citation',
          props: { citationKey: citationClusterToProp(cluster) },
        },
      };
    }
  }

  if (text[start] === '@' && knownKeys !== undefined) {
    const narrative = narrativeCitationAt(text, start, knownKeys);
    if (narrative !== undefined) {
      return {
        end: narrative.end,
        node: {
          type: 'citation',
          props: { citationKey: citationClusterToProp([narrative.item]) },
        },
      };
    }
  }

  if (text.startsWith('[#', start)) {
    const match = /^\[#([^\]\s]+)\]/.exec(text.slice(start));
    if (match !== null) {
      return {
        end: start + match[0].length,
        node: {
          type: 'crossRef',
          props: { refKey: match[1] },
        },
      };
    }
  }

  if (text[start] === '<') {
    const note = editorNoteAt(text, start);
    if (note !== undefined) {
      return {
        end: start + note.source.length,
        node: { type: 'note', props: { text: note.text } },
      };
    }
  }

  if (text[start] === '$') {
    const end = findInlineEquationEnd(text, start);
    if (end !== -1) {
      return {
        end: end + 1,
        node: {
          type: 'inlineEquation',
          props: { latex: text.slice(start + 1, end) },
        },
      };
    }
  }

  return undefined;
};

const textToInlineNodes = (
  node: JsonRecord,
  knownKeys: KnownCitationKeys | undefined,
): unknown[] => {
  const text = typeof node.text === 'string' ? node.text : '';
  // A citation or equation inside bold text stays typed: it cannot keep the
  // style. A note or the mark of a passage has none to keep, and typed out it
  // would be read as text. A number carries it along.
  const styles = isJsonRecord(node.styles) ? node.styles : {};
  const isStyled = Object.keys(styles).length > 0;
  if (isStyled && (!/<!--|\{\{|\[\[/.test(text) || styles.code === true)) {
    return [node];
  }
  const canStand = (token: ManuscriptInlineNode): boolean =>
    !isStyled ||
    token.type === 'note' ||
    token.type === 'optionMark' ||
    (token.type === 'namedValue' &&
      Object.keys(styles).every(
        (name) => name === 'bold' || name === 'italic',
      ));
  const result: unknown[] = [];
  let plainStart = 0;
  let cursor = 0;

  const pushPlainText = (end: number) => {
    if (end > plainStart) {
      result.push({ ...node, text: text.slice(plainStart, end) });
    }
  };

  while (cursor < text.length) {
    const token = nextToken(text, cursor, knownKeys);
    if (token === undefined || !canStand(token.node)) {
      cursor += 1;
      continue;
    }
    pushPlainText(cursor);
    result.push(
      token.node.type === 'namedValue'
        ? {
            ...token.node,
            props: {
              ...token.node.props,
              bold: styles.bold === true,
              italic: styles.italic === true,
            },
          }
        : token.node,
    );
    cursor = token.end;
    plainStart = cursor;
  }
  pushPlainText(text.length);

  return result.length === 0 ? [node] : result;
};

// A table block keeps its text one level down, in rows of cells.
const mapTableCells = (
  content: unknown,
  mapContent: (content: unknown) => unknown,
): unknown => {
  if (
    !isJsonRecord(content) ||
    content.type !== 'tableContent' ||
    !Array.isArray(content.rows)
  ) {
    return content;
  }
  return {
    ...content,
    rows: content.rows.map((row: unknown) =>
      isJsonRecord(row) && Array.isArray(row.cells)
        ? {
            ...row,
            cells: row.cells.map((cell: unknown) =>
              isJsonRecord(cell)
                ? { ...cell, content: mapContent(cell.content) }
                : mapContent(cell),
            ),
          }
        : row,
    ),
  };
};

const toManuscriptInlineContent = (
  content: unknown,
  knownKeys: KnownCitationKeys | undefined,
): unknown => {
  if (!Array.isArray(content))
    return mapTableCells(content, (cell) =>
      toManuscriptInlineContent(cell, knownKeys),
    );
  const splitScripts = createScriptSplitter();
  return content.flatMap((node: unknown) => {
    if (!isJsonRecord(node)) return [node];
    if (node.type === 'text' && typeof node.text === 'string') {
      return splitScripts(node).flatMap((run) =>
        textToInlineNodes(run, knownKeys),
      );
    }
    // A custom inline node cannot retain the link or its nested text styles.
    if (node.type === 'link' && Array.isArray(node.content)) {
      return [
        {
          ...node,
          content: node.content.flatMap((child: unknown) =>
            isJsonRecord(child) && typeof child.text === 'string'
              ? splitScripts(child)
              : [child],
          ),
        },
      ];
    }
    return [node];
  });
};

const inlineNodeToText = (node: JsonRecord): JsonRecord | undefined => {
  if (!isJsonRecord(node.props)) return undefined;
  if (node.type === 'inlineEquation' && typeof node.props.latex === 'string') {
    return { type: 'text', text: `$${node.props.latex}$`, styles: {} };
  }
  if (node.type === 'citation' && typeof node.props.citationKey === 'string') {
    return {
      type: 'text',
      text: citationTokenFromProp(node.props.citationKey),
      styles: {},
    };
  }
  if (node.type === 'crossRef' && typeof node.props.refKey === 'string') {
    return { type: 'text', text: `[#${node.props.refKey}]`, styles: {} };
  }
  if (node.type === 'note' && typeof node.props.text === 'string') {
    return {
      type: 'text',
      text: manuscriptNoteToMarkdown(node.props.text),
      styles: {},
    };
  }
  if (node.type === 'namedValue' && typeof node.props.name === 'string') {
    return {
      type: 'text',
      text: namedValueToken(node.props.name),
      styles: {
        ...(node.props.bold === true ? { bold: true } : {}),
        ...(node.props.italic === true ? { italic: true } : {}),
      },
    };
  }
  if (node.type === 'optionMark') {
    return { type: 'text', text: optionMarkText(node.props), styles: {} };
  }
  return undefined;
};

// `**bold **next` is not bold: Markdown wants the spaces outside the style, and
// the serializer otherwise writes them as `&#x20;`.
const moveSpacesOutOfStyle = (node: JsonRecord): JsonRecord[] => {
  if (typeof node.text !== 'string' || !isJsonRecord(node.styles)) {
    return [node];
  }
  const { bold, italic, strike, ...plainStyles } = node.styles;
  if (bold !== true && italic !== true && strike !== true) return [node];
  if (node.styles.code === true) return [node];
  const [, before, text, after] =
    /^([ \t]*)([\s\S]*?)([ \t]*)$/.exec(node.text) ?? [];
  return [
    { ...node, text: before, styles: plainStyles },
    { ...node, text },
    { ...node, text: after, styles: plainStyles },
  ].filter((run) => (run.text ?? '').length > 0);
};

const mergeAdjacentText = (content: unknown[]): unknown[] => {
  const merged: unknown[] = [];
  for (const node of content) {
    const previous = merged.at(-1);
    if (
      isJsonRecord(previous) &&
      isJsonRecord(node) &&
      previous.type === 'text' &&
      node.type === 'text' &&
      typeof previous.text === 'string' &&
      typeof node.text === 'string' &&
      JSON.stringify(previous.styles ?? {}) ===
        JSON.stringify(node.styles ?? {})
    ) {
      merged[merged.length - 1] = {
        ...previous,
        text: `${previous.text}${node.text}`,
      };
    } else {
      merged.push(node);
    }
  }
  return merged;
};

const fromManuscriptInlineContent = (content: unknown): unknown => {
  if (!Array.isArray(content))
    return mapTableCells(content, fromManuscriptInlineContent);
  return mergeAdjacentText(
    content.flatMap((node: unknown): unknown => {
      if (!isJsonRecord(node)) return node;
      if (node.type === 'text') {
        return moveSpacesOutOfStyle(scriptStyleToMarkers(node));
      }
      const tokenText = inlineNodeToText(node);
      if (tokenText !== undefined) return tokenText;
      if (node.type === 'link') {
        return { ...node, content: fromManuscriptInlineContent(node.content) };
      }
      return node;
    }),
  );
};

const displayEquationLatex = (block: JsonRecord): string | undefined => {
  if (block.type !== 'paragraph' || !Array.isArray(block.content)) {
    return undefined;
  }
  const content = block.content;
  if (
    content.length !== 1 ||
    !isJsonRecord(content[0]) ||
    content[0].type !== 'text' ||
    typeof content[0].text !== 'string'
  ) {
    return undefined;
  }
  const match = /^\$\$(\S(?:[^\r\n]*\S)?)\$\$$/.exec(content[0].text);
  return match?.[1];
};

const assetPlacementKey = (block: JsonRecord): string | undefined => {
  if (block.type !== 'paragraph' || !Array.isArray(block.content)) {
    return undefined;
  }
  const content = block.content;
  if (
    content.length !== 1 ||
    !isJsonRecord(content[0]) ||
    content[0].type !== 'text' ||
    typeof content[0].text !== 'string'
  ) {
    return undefined;
  }
  return /^\[\[asset:([^\]\s]+)\]\]$/.exec(content[0].text)?.[1];
};

// A ```mermaid fence is a code block everywhere except in the editor, where it
// is drawn. Only the source travels, so turning it back into the fence is exact.
const mermaidDiagramSource = (block: JsonRecord): string | undefined => {
  if (
    block.type !== 'codeBlock' ||
    !isJsonRecord(block.props) ||
    String(block.props.language).toLowerCase() !== 'mermaid' ||
    !Array.isArray(block.content)
  ) {
    return undefined;
  }
  const source = block.content
    .map((part) =>
      isJsonRecord(part) && typeof part.text === 'string' ? part.text : '',
    )
    .join('');
  return source.trim().length === 0 ? undefined : source;
};

const transformBlock = (
  block: unknown,
  toManuscript: boolean,
  knownKeys?: KnownCitationKeys,
): unknown => {
  if (!isJsonRecord(block)) return block;
  const children = Array.isArray(block.children)
    ? block.children.map((child) =>
        transformBlock(child, toManuscript, knownKeys),
      )
    : block.children;

  if (toManuscript) {
    if (block.type === 'codeBlock') {
      const source = mermaidDiagramSource(block);
      return source === undefined
        ? block
        : {
            ...block,
            type: 'mermaidDiagram',
            props: { source },
            content: undefined,
            children,
          };
    }
    const assetRefKey = assetPlacementKey(block);
    if (assetRefKey !== undefined) {
      return {
        ...block,
        type: 'assetPlacement',
        props: { refKey: assetRefKey },
        content: undefined,
        children,
      };
    }
    const latex = displayEquationLatex(block);
    if (latex !== undefined) {
      return {
        ...block,
        type: 'displayEquation',
        props: { latex },
        content: undefined,
        children,
      };
    }
    return {
      ...block,
      content: toManuscriptInlineContent(block.content, knownKeys),
      children,
    };
  }

  if (
    block.type === 'assetPlacement' &&
    isJsonRecord(block.props) &&
    typeof block.props.refKey === 'string'
  ) {
    return {
      ...block,
      type: 'paragraph',
      props: {
        backgroundColor: 'default',
        textColor: 'default',
        textAlignment: 'left',
      },
      content: [
        {
          type: 'text',
          text: `[[asset:${block.props.refKey}]]`,
          styles: {},
        },
      ],
      children,
    };
  }

  if (
    block.type === 'mermaidDiagram' &&
    isJsonRecord(block.props) &&
    typeof block.props.source === 'string'
  ) {
    return {
      ...block,
      type: 'codeBlock',
      props: { language: 'mermaid' },
      content: [{ type: 'text', text: block.props.source, styles: {} }],
      children,
    };
  }

  if (
    block.type === 'displayEquation' &&
    isJsonRecord(block.props) &&
    typeof block.props.latex === 'string'
  ) {
    return {
      ...block,
      type: 'paragraph',
      props: {
        backgroundColor: 'default',
        textColor: 'default',
        textAlignment: 'left',
      },
      content: [{ type: 'text', text: `$$${block.props.latex}$$`, styles: {} }],
      children,
    };
  }
  return {
    ...block,
    content: fromManuscriptInlineContent(block.content),
    children,
  };
};

export const manuscriptTokensToNodes = <TBlock>(
  blocks: TBlock[],
  knownKeys?: KnownCitationKeys,
): TBlock[] =>
  blocks.map((block) => transformBlock(block, true, knownKeys)) as TBlock[];

export const manuscriptNodesToTokens = <TBlock>(blocks: TBlock[]): TBlock[] =>
  blocks.map((block) => transformBlock(block, false)) as TBlock[];

const startsEscapableToken = (markdown: string, index: number): boolean =>
  markdown.startsWith('[@', index) ||
  markdown.startsWith('[#', index) ||
  paperTokenAt(markdown, index) !== undefined ||
  markdown[index] === '@' ||
  markdown[index] === '$';

// --- Raw-block preservation ---------------------------------------------
// BlockNote's Markdown parser deletes raw HTML (block tags, anchors, and
// comments vanish entirely — probed against @blocknote/core). Before parsing,
// runs of raw HTML are stashed inside a sentinel code block, which round-trips
// verbatim; on serialize the sentinel blocks are unwrapped back to their exact
// source lines. Anything else the parser normalizes (pipe-table separators,
// footnote syntax, definition lists) keeps its content, so only true deletion
// is stashed.
export const RAW_BLOCK_SENTINEL = '<!--manuscript-raw-->';
const RAW_BLOCK_END = '<!--/manuscript-raw-->';

const RAW_BLOCK_TAG =
  /^<(?:address|article|aside|blockquote|canvas|details|dialog|div|dl|embed|fieldset|figcaption|figure|footer|form|frame|frameset|header|hr|iframe|main|nav|object|ol|picture|pre|section|style|script|table|ul|video|audio)\b/i;
const RAW_ANCHOR_LINE = /^<a\s[^>]*(?:><\/a>|\/>)\s*$/i;

const isFenceLine = (line: string): boolean => /^\s*(```|~~~)/.test(line);

const stashRawBlocks = (markdown: string): string => {
  const lines = markdown.split('\n');
  const out: string[] = [];
  let index = 0;
  let inFence = false;
  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (isFenceLine(line)) {
      inFence = !inFence;
      out.push(line);
      index += 1;
      continue;
    }
    if (!inFence && trimmed.length > 0) {
      // A closed note becomes a chip of its own; only an unfinished one is raw.
      const isComment =
        trimmed.startsWith('<!--') &&
        editorNoteAt(lines.slice(index).join('\n').trimStart(), 0) ===
          undefined;
      const isRawHtml =
        trimmed.startsWith('<') &&
        (isComment ||
          RAW_ANCHOR_LINE.test(trimmed) ||
          RAW_BLOCK_TAG.test(trimmed));
      if (isRawHtml) {
        const rawLines: string[] = [];
        // HTML blocks run to the first blank line.
        while (index < lines.length) {
          const current = lines[index];
          if (current.trim().length === 0) break;
          if (isFenceLine(current)) break;
          rawLines.push(current);
          index += 1;
        }
        out.push('```', RAW_BLOCK_SENTINEL, ...rawLines, RAW_BLOCK_END, '```');
        continue;
      }
    }
    out.push(line);
    index += 1;
  }
  return out.join('\n');
};

const unstashRawBlocks = (markdown: string): string => {
  const lines = markdown.split('\n');
  const out: string[] = [];
  let index = 0;
  while (index < lines.length) {
    if (
      /^```\w*\s*$/.test(lines[index]) &&
      lines[index + 1]?.trim() === RAW_BLOCK_SENTINEL
    ) {
      index += 2;
      while (index < lines.length && lines[index].trim() !== RAW_BLOCK_END) {
        out.push(lines[index]);
        index += 1;
      }
      index += 1; // the end sentinel
      if (index < lines.length && lines[index].trim().startsWith('```')) {
        index += 1; // the closing fence
      }
      continue;
    }
    out.push(lines[index]);
    index += 1;
  }
  return out.join('\n');
};

const protectEscapedTokens = (markdown: string): string => {
  let protectedMarkdown = '';
  for (let index = 0; index < markdown.length; index += 1) {
    if (markdown[index] === ESCAPED_TOKEN_MARKER) {
      protectedMarkdown += `${ESCAPED_TOKEN_MARKER}${ESCAPED_TOKEN_MARKER}`;
      continue;
    }
    if (
      markdown[index] === '\\' &&
      isUnescaped(markdown, index) &&
      startsEscapableToken(markdown, index + 1)
    ) {
      protectedMarkdown += ESCAPED_TOKEN_MARKER;
    } else {
      protectedMarkdown += markdown[index];
    }
  }
  return protectedMarkdown;
};

const restoreEscapedTokens = (markdown: string): string => {
  let restoredMarkdown = '';
  for (let index = 0; index < markdown.length; index += 1) {
    if (markdown[index] !== ESCAPED_TOKEN_MARKER) {
      restoredMarkdown += markdown[index];
      continue;
    }
    if (markdown[index + 1] === ESCAPED_TOKEN_MARKER) {
      restoredMarkdown += ESCAPED_TOKEN_MARKER;
      index += 1;
      continue;
    }
    if (startsEscapableToken(markdown, index + 1)) {
      restoredMarkdown += '\\';
    }
  }
  return restoredMarkdown;
};

const mapEditorJson = (
  value: unknown,
  transform: (node: JsonRecord) => JsonRecord,
): unknown => {
  if (Array.isArray(value))
    return value.map((child) => mapEditorJson(child, transform));
  if (!isJsonRecord(value)) return value;
  const node = transform(value);
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [
      key,
      mapEditorJson(child, transform),
    ]),
  );
};

export const markdownToManuscriptBlocks = <TBlock>(
  editor: MarkdownEditor<TBlock>,
  markdown: string,
  // The paper's references, so that a bare `@key` can be told from a handle.
  knownKeys?: KnownCitationKeys,
): TBlock[] => {
  const math = createMathProtection(markdown);
  // Text that already holds one of the script markers keeps its tags as typed.
  const hasMarkers = SCRIPT_MARKER.test(markdown);
  const blocks = editor.tryParseMarkdownToBlocks(
    protectEscapedTokens(
      protectMarkdownMath(
        stashRawBlocks(markdown),
        math.stash,
        (source, index) => {
          const note = editorNoteAt(source, index);
          if (note !== undefined) {
            const end = index + note.source.length;
            // A note on lines of its own stays apart from the text below it.
            const isOwnBlock =
              /(?:^|\n[ \t]*\n)$/.test(source.slice(0, index)) &&
              /^[ \t]*\n(?![ \t]*\n)/.test(source.slice(end));
            return {
              text: `${math.stash(note.source)}${isOwnBlock ? '\n' : ''}`,
              length: note.source.length,
            };
          }
          // Its underscores and brackets are not Markdown.
          const token = paperTokenAt(source, index);
          if (token !== undefined) {
            return {
              text: math.stash(token.source),
              length: token.source.length,
            };
          }
          return hasMarkers ? undefined : scriptReplacementAt(source, index);
        },
      ),
    ),
  );
  const restored = mapEditorJson(blocks, (node) =>
    Object.fromEntries(
      Object.entries(node).map(([key, value]) => [
        key,
        typeof value === 'string' ? math.restore(value) : value,
      ]),
    ),
  ) as TBlock[];
  return manuscriptTokensToNodes(restored, knownKeys);
};

// A name typed by hand is written as it stands, or `{{slope_all}}` would get a
// backslash before its underscore and no longer be the name.
const stashTypedTokens = (
  node: JsonRecord,
  stash: (text: string) => string,
): string => {
  const text = String(node.text);
  if (isJsonRecord(node.styles) && node.styles.code === true) return text;
  let result = '';
  let index = 0;
  while (index < text.length) {
    const token =
      text[index - 1] === ESCAPED_TOKEN_MARKER || !isUnescaped(text, index)
        ? undefined
        : paperTokenAt(text, index);
    result += token === undefined ? text[index] : stash(token.source);
    index += token?.source.length ?? 1;
  }
  return result;
};

// Two runs of bold text side by side would each get their own asterisks, which
// Markdown can then read as something else.
const joinTextRuns = (value: unknown): unknown => {
  if (isJsonRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, joinTextRuns(item)]),
    );
  }
  if (!Array.isArray(value)) return value;
  const joined: unknown[] = [];
  for (const item of value.map(joinTextRuns)) {
    const previous = joined.at(-1);
    if (
      isJsonRecord(item) &&
      isJsonRecord(previous) &&
      item.type === 'text' &&
      previous.type === 'text' &&
      JSON.stringify(item.styles) === JSON.stringify(previous.styles)
    ) {
      joined[joined.length - 1] = {
        ...previous,
        text: `${String(previous.text)}${String(item.text)}`,
      };
    } else {
      joined.push(item);
    }
  }
  return joined;
};

export const manuscriptBlocksToMarkdown = <TBlock>(
  editor: MarkdownEditor<TBlock>,
  document: TBlock[],
): string => {
  const math = createMathProtection(JSON.stringify(document));
  const protectedBlocks = mapEditorJson(document, (node) => {
    if (node.type === 'note' && isJsonRecord(node.props)) {
      return {
        type: 'text',
        text: math.stash(
          manuscriptNoteToMarkdown(String(node.props.text ?? '')),
        ),
        styles: {},
      };
    }
    if (node.type === 'namedValue' || node.type === 'optionMark') {
      const token = inlineNodeToText(node);
      if (token === undefined) return node;
      return { ...token, text: math.stash(String(token.text)) };
    }
    if (node.type === 'text' && typeof node.text === 'string') {
      return { ...node, text: stashTypedTokens(node, math.stash) };
    }
    if (!isJsonRecord(node.props) || typeof node.props.latex !== 'string')
      return node;
    if (node.type === 'inlineEquation') {
      return {
        type: 'text',
        text: math.stash(`$${node.props.latex}$`),
        styles: {},
      };
    }
    if (node.type === 'displayEquation') {
      return {
        ...node,
        type: 'paragraph',
        props: {},
        content: [
          {
            type: 'text',
            text: math.stash(`$$${node.props.latex}$$`),
            styles: {},
          },
        ],
      };
    }
    return node;
  }) as TBlock[];
  return math.restore(
    unstashRawBlocks(
      restoreEscapedTokens(
        editor
          .blocksToMarkdownLossy(
            manuscriptNodesToTokens(joinTextRuns(protectedBlocks) as TBlock[]),
          )
          .replace(/&#xE0B([0-3]);/gi, (_entity, digit: string) =>
            String.fromCharCode(0xe0b0 + Number(digit)),
          )
          // Two runs of one superscript, such as plain and bold, share a tag.
          .replace(/\uE0B1\uE0B0|\uE0B3\uE0B2/g, '')
          .replace(SCRIPT_MARKERS_ALL, (marker) => SCRIPT_MARKERS[marker].tag),
      ),
    ),
  );
};
