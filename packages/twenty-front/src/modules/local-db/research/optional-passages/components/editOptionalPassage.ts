import { type Node as DocumentNode } from '@tiptap/pm/model';
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';

import {
  type DocumentPassage,
  passageEnd,
  readDocumentPassages,
} from '@/local-db/research/optional-passages/components/optionalPassageRanges';

// Edits of a whole passage in the open document, each one step to undo.

export const findPassageAt = (
  document: DocumentNode,
  markPosition: number,
): DocumentPassage | undefined =>
  readDocumentPassages(document).pairs.find(
    ({ open, with: withMark, close }) =>
      open.start === markPosition ||
      withMark?.start === markPosition ||
      close?.start === markPosition,
  );

const createMark = (
  state: EditorState,
  attributes: { kind: string; group?: string; passage?: string },
) => {
  const { group = '', passage = '' } = attributes;
  return state.schema.nodes.optionMark.create({
    kind: attributes.kind,
    group,
    passage,
  });
};

export type PassageTarget = {
  group: string;
  passage: string;
  // Printed in place of the passage while its group is off. Left as they are
  // when not given.
  wordsWhileOff?: string;
};

// The words between the first two marks, unless they hold more than plain text
// and so can only be edited where they stand.
export const readWordsWhileOff = (
  document: DocumentNode,
  { open, with: withMark }: DocumentPassage,
): string | undefined => {
  if (withMark === undefined) return undefined;
  const start = document.resolve(open.end);
  if (start.parent !== document.resolve(withMark.start).parent) {
    return undefined;
  }
  let isPlain = true;
  document.nodesBetween(open.end, withMark.start, (node) => {
    if (node.isInline && (!node.isText || node.marks.length > 0)) {
      isPlain = false;
    }
  });
  return isPlain ? document.textBetween(open.end, withMark.start) : undefined;
};

// A passage may not begin in one table cell and end in another: leaving it out
// would take the walls between them along.
export const canWrap = (
  state: EditorState,
  { from, to }: { from: number; to: number },
): boolean => {
  const start = state.doc.resolve(from);
  const end = state.doc.resolve(to);
  if (start.parent === end.parent) return true;
  const isInTable = (position: typeof start) =>
    Array.from({ length: position.depth }, (_, depth) =>
      position.node(depth + 1),
    ).some(({ type }) => type.name === 'table');
  return !isInTable(start) && !isInTable(end);
};

const NEW_WORDS = 'words';

// Sets the selected words aside as a passage. Without a selection, an empty
// one is started where the cursor is.
export const wrapSelection = (
  state: EditorState,
  { from, to }: { from: number; to: number },
  target: PassageTarget,
): Transaction => {
  const marks = [
    createMark(state, { kind: 'open', ...target }),
    ...(target.wordsWhileOff ? [state.schema.text(target.wordsWhileOff)] : []),
    createMark(state, { kind: 'with' }),
  ];
  const close = createMark(state, { kind: 'close' });
  const start = state.doc.resolve(from);
  const end = state.doc.resolve(to);
  const { tr } = state;
  if (start.parent.inlineContent && end.parent.inlineContent) {
    const isNew = from === to;
    tr.insert(to, isNew ? [state.schema.text(NEW_WORDS), close] : close).insert(
      from,
      marks,
    );
    // Typing goes on after the passage, or takes the place of the words that
    // only hold it open.
    const after = tr.mapping.map(to, 1);
    const wordsEnd = after - close.nodeSize;
    return tr.setSelection(
      isNew
        ? TextSelection.create(tr.doc, wordsEnd - NEW_WORDS.length, wordsEnd)
        : TextSelection.create(tr.doc, after),
    );
  }
  // A figure or an equation on a line of its own: the marks get lines too.
  const blockStart = start.before(Math.max(1, start.depth));
  const blockEnd = end.after(Math.max(1, end.depth));
  return tr
    .insert(blockEnd, paragraphOf(state, [close]))
    .insert(blockStart, paragraphOf(state, marks));
};

const paragraphOf = (state: EditorState, content: DocumentNode[]) =>
  state.schema.nodes.blockContainer.create(
    null,
    state.schema.nodes.paragraph.create(null, content),
  );

export const changePassage = (
  state: EditorState,
  passage: DocumentPassage,
  { wordsWhileOff, ...target }: PassageTarget,
): Transaction => {
  const { open, with: withMark } = passage;
  const { tr } = state;
  if (
    wordsWhileOff !== undefined &&
    withMark !== undefined &&
    wordsWhileOff !== readWordsWhileOff(state.doc, passage)
  ) {
    tr.replaceWith(
      open.end,
      withMark.start,
      wordsWhileOff === '' ? [] : state.schema.text(wordsWhileOff),
    );
  }
  return tr.setNodeMarkup(open.start, undefined, {
    ...state.doc.nodeAt(open.start)?.attrs,
    ...target,
  });
};

// Takes the marks away and leaves the passage as ordinary text. The words that
// stood in for it go with them.
export const keepPassage = (
  state: EditorState,
  passage: DocumentPassage,
): Transaction => {
  const { open, with: withMark, close } = passage;
  const { tr } = state;
  if (close !== undefined) tr.delete(close.start, close.end);
  return withMark === undefined
    ? tr.delete(open.start, open.end)
    : tr.delete(open.start, withMark.end);
};

export const deletePassage = (
  state: EditorState,
  passage: DocumentPassage,
): Transaction => state.tr.delete(passage.open.start, passageEnd(passage));
