import { type Node as DocumentNode } from '@tiptap/pm/model';

import {
  type OptionPair,
  type OptionToken,
  pairOptionTokens,
} from '@/local-db/research/optional-passages/optionalPassages';

// The marks of optional passages in an open document.
export type DocumentMark = {
  kind: OptionToken['kind'];
  group: string;
  passage: string;
  start: number;
  end: number;
  // Where the text it stands in ends. A passage without an end stops there.
  textEnd: number;
};

export const readDocumentMarks = (document: DocumentNode): DocumentMark[] => {
  const marks: DocumentMark[] = [];
  document.descendants((node, position) => {
    if (node.type.name !== 'optionMark') return true;
    marks.push({
      kind: node.attrs.kind,
      group: node.attrs.group,
      passage: node.attrs.passage,
      start: position,
      end: position + node.nodeSize,
      textEnd: document.resolve(position).end(),
    });
    return false;
  });
  return marks;
};

export type DocumentPassage = OptionPair<DocumentMark>;

export const readDocumentPassages = (document: DocumentNode) =>
  pairOptionTokens(readDocumentMarks(document));

export const passageEnd = ({ open, with: withMark, close }: DocumentPassage) =>
  close?.end ?? withMark?.textEnd ?? open.end;

type Range = { from: number; to: number };

// What is not printed: the passage while its group is off, and the words that
// stand in for it while it is on.
export const unprintedRanges = (
  document: DocumentNode,
  isGroupOn: (group: string) => boolean,
): Range[] =>
  readDocumentPassages(document).pairs.flatMap((pair): Range[] => {
    const { open, with: withMark, close } = pair;
    const contentEnd = close?.start ?? withMark?.textEnd ?? open.end;
    if (withMark === undefined) return [];
    return isGroupOn(open.group)
      ? [{ from: open.end, to: withMark.start }]
      : [{ from: withMark.end, to: contentEnd }];
  });
