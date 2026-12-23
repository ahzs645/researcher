import { FormattingToolbarExtension } from '@blocknote/core/extensions';
import {
  FormattingToolbar,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  useExtension,
} from '@blocknote/react';
import { IconMessage } from 'twenty-ui/display';

import { useStartComment } from '@/local-db/research/components/editor/ManuscriptCommentContext';
import { MakeOptionalButton } from '@/local-db/research/optional-passages/components/MakeOptionalButton';
import { MANUSCRIPT_EDITOR_SCHEMA } from '@/local-db/research/components/editor/ManuscriptEditorSchema';
import { readEditorSelection } from '@/local-db/research/components/editor/readEditorSelection';

type ScriptStyleName = 'superscript' | 'subscript';

const SCRIPT_BUTTONS: Record<
  ScriptStyleName,
  { label: string; sign: string; other: ScriptStyleName }
> = {
  superscript: { label: 'Superscript', sign: 'x²', other: 'subscript' },
  subscript: { label: 'Subscript', sign: 'x₂', other: 'superscript' },
};

const ScriptStyleButton = ({
  scriptStyle,
}: {
  scriptStyle: ScriptStyleName;
}) => {
  const Components = useComponentsContext();
  const editor = useBlockNoteEditor(MANUSCRIPT_EDITOR_SCHEMA);
  const isActive = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current.isEditable
        ? current.getActiveStyles()[scriptStyle] === true
        : undefined,
  });
  if (isActive === undefined || Components === undefined) return null;
  const { label, sign, other } = SCRIPT_BUTTONS[scriptStyle];
  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label={label}
      mainTooltip={label}
      isSelected={isActive}
      icon={<span aria-hidden>{sign}</span>}
      onClick={() => {
        editor.focus();
        editor.removeStyles({ [other]: true });
        editor.toggleStyles({ [scriptStyle]: true });
      }}
    />
  );
};

const CommentButton = () => {
  const Components = useComponentsContext();
  const editor = useBlockNoteEditor(MANUSCRIPT_EDITOR_SCHEMA);
  const startComment = useStartComment();
  const toolbar = useExtension(FormattingToolbarExtension);
  if (Components === undefined || startComment === undefined) return null;
  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label="Comment"
      mainTooltip="Comment on these words"
      icon={<IconMessage size={16} aria-hidden />}
      onClick={() => {
        startComment(readEditorSelection(editor));
        // It would cover the comment being written.
        toolbar.store.setState(() => false);
      }}
    />
  );
};

// BlockNote's own toolbar with the buttons a paper needs beside it.
export const ManuscriptFormattingToolbar = () => {
  const items = getFormattingToolbarItems();
  const afterStrike =
    items.findIndex(({ key }) => key === 'strikeStyleButton') + 1;
  return (
    <FormattingToolbar>
      {[
        ...items.slice(0, afterStrike),
        <ScriptStyleButton key="superscriptButton" scriptStyle="superscript" />,
        <ScriptStyleButton key="subscriptButton" scriptStyle="subscript" />,
        ...items.slice(afterStrike),
        <MakeOptionalButton key="makeOptionalButton" />,
        <CommentButton key="commentButton" />,
      ]}
    </FormattingToolbar>
  );
};
