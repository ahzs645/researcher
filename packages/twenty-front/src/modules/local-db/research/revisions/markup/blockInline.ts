import {
  latexToInlineRuns,
  manuscriptInlineSegments,
} from '@/local-db/research/manuscript/manuscriptInlineMath';
import {
  markRevision,
  type RevisionKind,
} from '@/local-db/research/manuscript/manuscriptRevisionMarks';

import { diffInline, INLINE_PIECES, isFillerText } from './alignBlocks';

// The text of one block of a paper, as the exporters read it: styled strings
// and links.

type StyledText = {
  type: 'text';
  text: string;
  styles: Record<string, unknown>;
};
type LinkedText = { type: 'link'; href: string; content: StyledText[] };
export type InlineContent = StyledText | LinkedText;

type InlineToken = {
  text: string;
  styles: Record<string, unknown>;
  href: string | null;
  look: string;
};

// An equation or a raised passage changes as a whole: half of one would leave
// its other half without a beginning.
const PIECES = new RegExp(
  `\u2061[^\u2064]*\u2064|\u200B[^\u200C]*\u200C|\u200D[^\u2060]*\u2060|${INLINE_PIECES.source}`,
  'gu',
);

const splitText = (text: string): string[] => text.match(PIECES) ?? [];

const tokensOf = (content: InlineContent[]): InlineToken[] =>
  content.flatMap((item) => {
    const texts = item.type === 'link' ? item.content : [item];
    const href = item.type === 'link' ? item.href : null;
    return texts.flatMap(({ text, styles }) =>
      splitText(text).map((piece) => ({
        text: piece,
        styles,
        href,
        look: JSON.stringify([href, styles]),
      })),
    );
  });

const contentOf = (
  tokens: InlineToken[],
  kind: RevisionKind | null,
): InlineContent[] => {
  const groups: InlineToken[][] = [];
  for (const token of tokens) {
    const group = groups.at(-1);
    if (group !== undefined && group[0].look === token.look) group.push(token);
    else groups.push([token]);
  }
  return groups.map((group): InlineContent => {
    const text = group.map((token) => token.text).join('');
    const styled: StyledText = {
      type: 'text',
      text: kind === null ? text : markRevision(text, kind),
      styles: group[0].styles,
    };
    const { href } = group[0];
    return href === null ? styled : { type: 'link', href, content: [styled] };
  });
};

export const markContent = (
  content: InlineContent[],
  kind: RevisionKind,
): InlineContent[] => contentOf(tokensOf(content), kind);

export const mergeContent = (
  before: InlineContent[],
  after: InlineContent[],
): InlineContent[] =>
  diffInline(tokensOf(before), tokensOf(after), {
    keyOf: ({ text, look }) => `${look}${text}`,
    isBlank: ({ text }) => text.trim().length === 0,
    isFiller: ({ text }) => isFillerText(text),
  }).flatMap(({ kind, tokens }, index, parts) => [
    // Old and new touch otherwise: “9095” for 90 that became 95.
    ...(kind === 'ADDED' &&
    parts[index - 1]?.kind === 'REMOVED' &&
    !/\s$/.test(parts[index - 1].tokens.at(-1)?.text ?? '') &&
    !/^\s/.test(tokens[0]?.text ?? '')
      ? [{ type: 'text' as const, text: ' ', styles: {} }]
      : []),
    ...contentOf(tokens, kind === 'SAME' ? null : kind),
  ]);

export const mergeStrings = (before: string, after: string): string => {
  const plain = (text: string): InlineContent[] =>
    text.length === 0 ? [] : [{ type: 'text', text, styles: {} }];
  return mergeContent(plain(before), plain(after))
    .map((item) => (item.type === 'text' ? item.text : ''))
    .join('');
};

export const contentText = (content: InlineContent[]): string =>
  content
    .map((item) =>
      item.type === 'link' ? contentText(item.content) : item.text,
    )
    .join('');

// What a reader sees: raised text and equations without their marks.
export const printedText = (text: string): string =>
  manuscriptInlineSegments(text)
    .map((segment) =>
      segment.kind === 'math'
        ? latexToInlineRuns(segment.latex)
            .map((run) => run.text)
            .join('')
        : segment.text,
    )
    .join('');
