import { type ReviewParagraph } from 'document-kit/word-review';

import {
  insertedMarkdown,
  PLAIN_LOOK,
  type LiveToken,
} from './insertedMarkdown';
import { type StreamPiece } from './receivedGroups';
import {
  parseSourceFieldKey,
  sourceFieldKey,
  type SentParagraph,
  type SourceBlockKind,
  type SourceSplice,
} from './wordReviewTypes';

const RUNNING_TEXT: SourceBlockKind[] = [
  'PARAGRAPH',
  'LIST_ITEM',
  'HEADING',
  'EQUATION',
  'CODE',
];

export const isRunningText = (sent: SentParagraph | undefined): boolean =>
  sent?.source !== undefined &&
  RUNNING_TEXT.includes(sent.source.kind) &&
  sent.source.key.endsWith('/content');

const headingLevelOf = (paragraph: ReviewParagraph): number | undefined =>
  paragraph.headingLevel;

// A whole paragraph a co-author wrote, as the paper stores one.
export const newParagraphMarkdown = (
  paragraph: ReviewParagraph,
  pieces: StreamPiece[],
  liveTokens: LiveToken[],
): string => {
  const text = insertedMarkdown(
    pieces,
    'PARAGRAPH',
    PLAIN_LOOK,
    liveTokens,
  ).trim();
  if (text.length === 0) return '';
  const level = headingLevelOf(paragraph);
  if (level !== undefined) return `${'#'.repeat(Math.min(6, level))} ${text}`;
  if (paragraph.list !== undefined) {
    return `${'  '.repeat(paragraph.list.level)}${paragraph.list.ordered ? '1.' : '-'} ${text}`;
  }
  return text;
};

export const isListText = (markdown: string): boolean =>
  /^\s*(?:-|\d+\.) /.test(markdown);

// New paragraphs after the sent paragraph with this number, in the nearest
// running text. Undefined where there is none, as among the references.
export const placeNewParagraphs = (
  sent: SentParagraph[],
  sources: Record<string, string>,
  afterIndex: number,
  paragraphs: string[],
): SourceSplice | undefined => {
  if (paragraphs.length === 0) return undefined;
  const joined = paragraphs.reduce((text, paragraph, index) =>
    [
      text,
      isListText(paragraph) && isListText(paragraphs[index - 1])
        ? '\n'
        : '\n\n',
      paragraph,
    ].join(''),
  );
  const previous = sent[afterIndex];
  if (previous?.source !== undefined && isRunningText(previous)) {
    const { key, end, kind } = previous.source;
    const isSameList = kind === 'LIST_ITEM' && isListText(paragraphs[0]);
    return {
      key,
      start: end,
      end,
      text: `${isSameList ? '\n' : '\n\n'}${joined}`,
    };
  }
  if (previous?.source?.kind === 'SECTION_HEADING') {
    const { recordId } = parseSourceFieldKey(previous.source.key);
    const key = sourceFieldKey({
      objectName: 'manuscriptSection',
      recordId,
      field: 'content',
    });
    const content = sources[key];
    if (content === undefined) return undefined;
    return {
      key,
      start: 0,
      end: 0,
      text: content.trim().length === 0 ? joined : `${joined}\n\n`,
    };
  }
  // After a figure, a table or something the export makes: before the text
  // that follows in the same section, or after the text before it.
  if (previous === undefined || previous.source === undefined) return undefined;
  for (let index = afterIndex + 1; index < sent.length; index += 1) {
    const { source } = sent[index];
    if (source?.kind === 'SECTION_HEADING') break;
    if (source === undefined || !isRunningText(sent[index])) continue;
    return {
      key: source.key,
      start: source.start,
      end: source.start,
      text: `${joined}\n\n`,
    };
  }
  for (let index = afterIndex - 1; index >= 0; index -= 1) {
    const { source } = sent[index];
    if (source?.kind === 'SECTION_HEADING') break;
    if (source === undefined || !isRunningText(sent[index])) continue;
    return {
      key: source.key,
      start: source.end,
      end: source.end,
      text: `\n\n${joined}`,
    };
  }
  return undefined;
};

// The whole paragraph and the empty line that kept it apart.
export const removeParagraph = (
  paragraph: SentParagraph,
  sources: Record<string, string>,
): SourceSplice | undefined => {
  if (paragraph.source === undefined || !isRunningText(paragraph)) {
    return undefined;
  }
  const { key, start, end } = paragraph.source;
  const source = sources[key];
  const after = /^\s*/.exec(source.slice(end))?.[0].length ?? 0;
  if (end + after < source.length) {
    return { key, start, end: end + after, text: '' };
  }
  const before = /\s*$/.exec(source.slice(0, start))?.[0].length ?? 0;
  return { key, start: start - before, end, text: '' };
};
