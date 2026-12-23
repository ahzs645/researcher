import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  inlineMarkupToPlainText,
  markInlineText,
} from '@/local-db/research/manuscript/manuscriptInlineMath';

import {
  listExpectedParagraphs,
  type ExpectedParagraph,
} from './expectedParagraphs';
import { guessPrintedText } from './printedAlignment';
import { type SentCopy, type SentParagraph } from './wordReviewTypes';

const plain = (text: string): string =>
  inlineMarkupToPlainText(markInlineText(text)).replace(/[*_]/g, '');

// Stands in for a sent copy when none is known: a file exported by an earlier
// version, or on another computer. The words are what the paper should print,
// without a word on how it looked.
export const guessSentCopy = (
  // Prepared with citation anchors.
  bundle: ManuscriptBundle,
  { id, createdAt }: Pick<SentCopy, 'id' | 'createdAt'>,
): SentCopy => {
  const { items, sources, hidden } = listExpectedParagraphs(bundle);
  const paragraphs: SentParagraph[] = [];
  const add = (
    text: string,
    details: Pick<SentParagraph, 'source' | 'cell'> = {},
  ) => {
    paragraphs.push({
      mark: `guessed_${paragraphs.length}`,
      text,
      looks: [],
      equations: [],
      ...details,
    });
  };
  const addExpected = (
    { key, kind, start, end, tokens, cell }: ExpectedParagraph,
    table?: number,
  ) => {
    const { text, spans } = guessPrintedText(tokens);
    add(text, {
      source: { key, kind, start, end, spans },
      ...(cell === undefined || table === undefined
        ? {}
        : { cell: { table, ...cell } }),
    });
  };
  items.forEach((item, index) => {
    if (item.kind === 'PARAGRAPH') addExpected(item.paragraph);
    else item.cells.forEach((cell) => addExpected(cell, index));
    if (index > 0) return;
    const { metadata } = bundle;
    for (const line of [
      metadata.authors,
      ...metadata.affiliations.split('\n'),
      ...metadata.titlePageExtraLines,
      metadata.correspondingAuthor,
    ]) {
      if (line.trim().length > 0) add(plain(line));
    }
  });
  if (bundle.bibliography.length > 0) {
    add('References');
    for (const { text } of bundle.bibliography) add(plain(text));
  }
  return {
    version: 1,
    id,
    manuscriptId: bundle.sourceInput.manuscript.id,
    createdAt,
    fileName: '',
    paragraphs,
    sources,
    ...(Object.keys(hidden).length === 0 ? {} : { hidden }),
    valueNames: [...bundle.paperText.values.keys()],
  };
};
