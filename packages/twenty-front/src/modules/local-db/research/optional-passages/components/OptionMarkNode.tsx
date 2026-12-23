import { type BlockNoteEditor } from '@blocknote/core';
import { createReactInlineContentSpec } from '@blocknote/react';
import { useRef, useState } from 'react';
import { type EditorState, type Transaction } from '@tiptap/pm/state';
import { Button } from 'twenty-ui/input';

import {
  StyledInlineAnchor,
  StyledOptionMark,
} from '@/local-db/research/components/editor/manuscriptChipStyles';
import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import {
  StyledDataHint,
  StyledDataProblem,
  StyledDataRow,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  changePassage,
  deletePassage,
  findPassageAt,
  keepPassage,
  readWordsWhileOff,
} from '@/local-db/research/optional-passages/components/editOptionalPassage';
import { type DocumentPassage } from '@/local-db/research/optional-passages/components/optionalPassageRanges';
import { OptionalPassagePicker } from '@/local-db/research/optional-passages/components/OptionalPassagePicker';
import { type OptionToken } from '@/local-db/research/optional-passages/optionalPassages';

type OptionMarkChipProps = {
  kind: OptionToken['kind'];
  group: string;
  passage: string;
  // Any schema will do: only the document behind it is used.
  // oxlint-disable-next-line typescript/no-explicit-any
  editor: BlockNoteEditor<any, any, any>;
};

const markPositionOf = (
  editor: OptionMarkChipProps['editor'],
  element: HTMLElement | null,
): number | undefined => {
  const view = editor.prosemirrorView;
  if (element === null || view === undefined) return undefined;
  const near = view.posAtDOM(element, 0);
  return [near, near - 1].find(
    (position) =>
      position >= 0 &&
      view.state.doc.nodeAt(position)?.type.name === 'optionMark',
  );
};

const WORDS: Record<Exclude<OptionToken['kind'], 'open'>, string> = {
  with: 'when on:',
  close: 'end',
};

export const OptionMarkChip = ({
  kind,
  group,
  passage,
  editor,
}: OptionMarkChipProps) => {
  const { groups, text } = usePaperData();
  const anchorRef = useRef<HTMLSpanElement>(null);
  // Undefined while closed, null for a mark that has lost its other half.
  const [found, setFound] = useState<DocumentPassage | null | undefined>();
  const isKnown = text.isKnownGroup(group);
  const isOn = text.isGroupOn(group);
  const close = () => setFound(undefined);

  const open = () => {
    const position = markPositionOf(editor, anchorRef.current);
    if (position === undefined) return;
    setFound(findPassageAt(editor.prosemirrorState.doc, position) ?? null);
  };
  const edit = (
    change: (state: EditorState, passage: DocumentPassage) => Transaction,
  ) => {
    if (found === undefined || found === null) return;
    close();
    editor.prosemirrorView?.dispatch(change(editor.prosemirrorState, found));
    editor.focus();
  };
  const removeMark = () => {
    const position = markPositionOf(editor, anchorRef.current);
    if (position === undefined) return;
    close();
    editor.prosemirrorView?.dispatch(
      editor.prosemirrorState.tr.delete(position, position + 1),
    );
  };

  const label =
    kind === 'open'
      ? `${isKnown ? text.groupName(group) : group} · ${isOn ? 'on' : 'off'}, when off:`
      : WORDS[kind];
  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledOptionMark
        type="button"
        isWarning={kind === 'open' && groups.length > 0 && !isKnown}
        title={
          kind === 'open'
            ? `Optional passage “${passage}” of the group “${text.groupName(group)}”, which is ${isOn ? 'on' : 'off'}`
            : kind === 'with'
              ? 'From here on: the passage itself, printed while its group is on'
              : 'The end of an optional passage'
        }
        aria-label={
          kind === 'open'
            ? `Optional passage ${passage}, group ${text.groupName(group)}, ${isOn ? 'on' : 'off'}`
            : kind === 'with'
              ? 'Optional passage begins'
              : 'Optional passage ends'
        }
        onClick={open}
      >
        {label}
      </StyledOptionMark>
      {found !== undefined ? (
        <ManuscriptEditorPopover anchorRef={anchorRef} onClose={close}>
          {found === null ? (
            <>
              <StyledDataProblem>
                This mark has lost its other half.
              </StyledDataProblem>
              <StyledDataRow>
                <Button
                  title="Remove this mark"
                  variant="secondary"
                  size="medium"
                  onClick={removeMark}
                />
              </StyledDataRow>
            </>
          ) : (
            <>
              {found.with === undefined ? (
                <StyledDataProblem>
                  Only the place is marked here. The words of the passage are
                  missing.
                </StyledDataProblem>
              ) : null}
              {found.with !== undefined && found.close === undefined ? (
                <StyledDataProblem>
                  The end of this passage is missing, so it ends with its
                  paragraph.
                </StyledDataProblem>
              ) : null}
              <OptionalPassagePicker
                initial={{
                  group: found.open.group,
                  passage: found.open.passage,
                  wordsWhileOff: readWordsWhileOff(
                    editor.prosemirrorState.doc,
                    found,
                  ),
                }}
                submitLabel="Save"
                onSubmit={(target) =>
                  edit((state, current) =>
                    changePassage(state, current, target),
                  )
                }
              />
              <StyledDataHint>
                Or decide about this passage alone:
              </StyledDataHint>
              <StyledDataRow>
                <Button
                  title="Make it ordinary text"
                  variant="secondary"
                  size="medium"
                  onClick={() => edit(keepPassage)}
                />
                <Button
                  title="Delete the passage"
                  variant="secondary"
                  accent="danger"
                  size="medium"
                  onClick={() => edit(deletePassage)}
                />
              </StyledDataRow>
            </>
          )}
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

export const OptionMark = createReactInlineContentSpec(
  {
    type: 'optionMark',
    propSchema: {
      kind: { default: 'open', values: ['open', 'with', 'close'] },
      group: { default: '' },
      passage: { default: '' },
    },
    content: 'none',
  } as const,
  {
    render: ({ editor, inlineContent }) => (
      <OptionMarkChip
        kind={inlineContent.props.kind}
        group={inlineContent.props.group}
        passage={inlineContent.props.passage}
        editor={editor}
      />
    ),
  },
);
