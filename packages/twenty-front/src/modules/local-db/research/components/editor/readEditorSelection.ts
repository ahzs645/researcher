import { docToBlocks } from '@blocknote/core';

import { type ManuscriptEditor } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { manuscriptBlocksToMarkdown } from '@/local-db/research/manuscript/manuscriptEditorContent';

// From the private use area, so a paper never holds them.
const START = '\uE010';
const END = '\uE011';

export type EditorSelection = {
  // The section's Markdown as it stands in the editor.
  text: string;
  passage: { start: number; end: number };
};

// The selected words as a place in the section's Markdown. The text is written
// out once more with a sign on either side of them; the editor keeps its own.
export const readEditorSelection = (
  editor: ManuscriptEditor,
): EditorSelection | undefined => {
  const { selection, tr } = editor.prosemirrorState;
  if (selection.empty) return undefined;
  try {
    const { doc } = tr
      .insertText(END, selection.to)
      .insertText(START, selection.from);
    const marked = manuscriptBlocksToMarkdown(
      editor,
      docToBlocks(doc) as unknown as typeof editor.document,
    );
    const start = marked.indexOf(START);
    const end = marked.indexOf(END) - START.length;
    if (start < 0 || end <= start) return undefined;
    return {
      text: marked.replace(START, '').replace(END, ''),
      passage: { start, end },
    };
  } catch {
    // A picture or a whole table is selected: there are no words to mark.
    return undefined;
  }
};
