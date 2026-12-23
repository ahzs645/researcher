import { useState } from 'react';

import { type ManuscriptEditor } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import { StyledDataProblem } from '@/local-db/research/linked-data/components/paperDataStyles';
import {
  canWrap,
  wrapSelection,
} from '@/local-db/research/optional-passages/components/editOptionalPassage';
import { OptionalPassagePicker } from '@/local-db/research/optional-passages/components/OptionalPassagePicker';

const NAME_WORD_COUNT = 3;

// The form that sets the selected words aside, placed under them.
export const MakeOptionalPopover = ({
  editor,
  onClose,
}: {
  editor: ManuscriptEditor;
  onClose: () => void;
}) => {
  // Taken once: typing in the form moves the cursor out of the text.
  const [selection] = useState(() => {
    const { from, to } = editor.prosemirrorState.selection;
    const box = editor.prosemirrorView.coordsAtPos(to);
    return {
      from,
      to,
      anchor: {
        current: {
          getBoundingClientRect: () =>
            new DOMRect(box.left, box.top, 0, box.bottom - box.top),
          contains: () => false,
        } as unknown as HTMLElement,
      },
      words: editor.prosemirrorState.doc
        .textBetween(from, to, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, NAME_WORD_COUNT)
        .join(' '),
    };
  });
  const range = { from: selection.from, to: selection.to };

  return (
    <ManuscriptEditorPopover anchorRef={selection.anchor} onClose={onClose}>
      {canWrap(editor.prosemirrorState, range) ? (
        <OptionalPassagePicker
          suggestedName={selection.words}
          submitLabel="Make optional"
          onSubmit={(target) => {
            onClose();
            editor.prosemirrorView.dispatch(
              wrapSelection(editor.prosemirrorState, range, target),
            );
            editor.focus();
          }}
        />
      ) : (
        <StyledDataProblem>
          An optional passage can lie inside one cell of a table or hold the
          whole table, but not go from one cell into another. Change the
          selection and try again.
        </StyledDataProblem>
      )}
    </ManuscriptEditorPopover>
  );
};
