import {
  FormattingToolbar,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
} from '@blocknote/react';

import { MANUSCRIPT_EDITOR_SCHEMA } from '@/local-db/research/components/editor/ManuscriptEditorSchema';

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

// BlockNote's own toolbar with the two buttons a paper needs beside it.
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
      ]}
    </FormattingToolbar>
  );
};
