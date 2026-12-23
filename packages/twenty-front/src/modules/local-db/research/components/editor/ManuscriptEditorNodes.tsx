import {
  type BlockNoteEditor,
  type BlockSchema,
  type InlineContentSchema,
  type StyleSchema,
} from '@blocknote/core';
import { createReactInlineContentSpec } from '@blocknote/react';
import { styled } from '@linaria/react';
import katex from 'katex';
import { useRef, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledResearchTextarea } from '@/local-db/research/components/interface/ResearchFields';
import { useManuscriptEditorContext } from '@/local-db/research/components/editor/ManuscriptEditorContext';
import { ManuscriptCitationClusterEditor } from '@/local-db/research/components/editor/ManuscriptCitationClusterEditor';
import { StyledInlineAnchor } from '@/local-db/research/components/editor/manuscriptChipStyles';
import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import { SECTION_REFERENCE_PREFIX } from '@/local-db/research/manuscript/manuscriptSectionReferences';
import { ManuscriptCrossRefPicker } from '@/local-db/research/components/editor/ManuscriptEditorPickers';
import {
  equationValidationError,
  ManuscriptEquationEditor,
} from '@/local-db/research/import-wizard/components/ManuscriptEquationEditor';
import {
  citationClusterKey,
  formatInTextCitation,
} from '@/local-db/research/manuscript/manuscriptCitations';
import {
  citationClusterFromProp,
  citationTokenFromProp,
} from '@/local-db/research/manuscript/manuscriptEditorContent';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { fillNamedValues } from '@/local-db/research/paper-text/fillNamedValues';
import { isSwitchedOffAsset } from '@/local-db/research/paper-text/numberPaperAssets';
import { resolveAssetKey } from '@/local-db/research/manuscript/manuscriptNumbering';

const StyledChip = styled.button<{ warning?: boolean }>`
  background: ${({ warning }) =>
    warning
      ? themeCssVariables.color.yellow3
      : themeCssVariables.background.transparent.blue};
  border: 1px solid
    ${({ warning }) =>
      warning
        ? themeCssVariables.color.yellow7
        : themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.pill};
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font: inherit;
  line-height: 1.35;
  padding: 0 ${themeCssVariables.spacing[1]};
`;

const StyledEquationButton = styled.button`
  background: transparent;
  border: 0;
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font: inherit;
  padding: 0 ${themeCssVariables.spacing[0.5]};

  &:hover {
    background: ${themeCssVariables.background.transparent.light};
  }
`;

const StyledFallback = styled.code`
  font-family: monospace;
`;

const StyledActions = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const renderInlineKatex = (latex: string): string | undefined => {
  try {
    return katex.renderToString(latex, {
      displayMode: false,
      throwOnError: false,
    });
  } catch {
    return undefined;
  }
};

const replaceInlineNodeWithText = <
  TBlockSchema extends BlockSchema,
  TInlineContentSchema extends InlineContentSchema,
  TStyleSchema extends StyleSchema,
>(
  editor: BlockNoteEditor<TBlockSchema, TInlineContentSchema, TStyleSchema>,
  element: HTMLElement | null,
  text: string,
) => {
  if (element === null) return;
  const { state, view } = editor._tiptapEditor;
  const initialPosition = view.posAtDOM(element, 0);
  const position = state.doc.nodeAt(initialPosition)
    ? initialPosition
    : Math.max(0, initialPosition - 1);
  const node = state.doc.nodeAt(position);
  if (node === null) return;
  editor.transact((transaction) =>
    transaction.insertText(text, position, position + node.nodeSize),
  );
};

type InlineEquationNodeProps = {
  latex: string;
  onSave: (latex: string) => void;
};

const InlineEquationNode = ({ latex, onSave }: InlineEquationNodeProps) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(latex);
  const { text } = usePaperData();
  // A number of the paper shows its value, as it does in print.
  const rendered = renderInlineKatex(
    fillNamedValues(`$${latex}$`, text.states).slice(1, -1),
  );
  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledEquationButton
        type="button"
        aria-label={`Edit inline equation ${latex}`}
        onClick={() => {
          setDraft(latex);
          setIsOpen(true);
        }}
      >
        {rendered === undefined ? (
          <StyledFallback>{latex}</StyledFallback>
        ) : (
          <span dangerouslySetInnerHTML={{ __html: rendered }} />
        )}
      </StyledEquationButton>
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <ManuscriptEquationEditor
            markdown={`$$${draft}$$`}
            onChange={(markdown) => setDraft(markdown.slice(2, -2))}
          />
          <StyledActions>
            <Button
              title="Save equation"
              variant="primary"
              accent="blue"
              size="medium"
              disabled={equationValidationError(draft) !== null}
              onClick={() => {
                onSave(draft);
                setIsOpen(false);
              }}
            />
          </StyledActions>
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

type ManuscriptCitationChipProps = {
  // One source or a whole cluster, as `citationClusterToProp` writes it.
  citationKey: string;
  onRemove: (element: HTMLElement | null) => void;
  onSave: (citationKey: string) => void;
};

export const ManuscriptCitationChip = ({
  citationKey,
  onRemove,
  onSave,
}: ManuscriptCitationChipProps) => {
  const { citationContext, citationLabels, isCitationStyleLoading } =
    useManuscriptEditorContext();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const cluster = citationClusterFromProp(citationKey);
  const keys = cluster.map((item) => item.citationKey);
  const rawToken = citationTokenFromProp(citationKey);
  const resolved =
    keys.length > 0 &&
    keys.every((key) => citationContext.referencesByKey.has(key));
  const label = !resolved
    ? rawToken
    : (citationLabels.get(citationClusterKey(cluster)) ??
      (isCitationStyleLoading
        ? '…'
        : formatInTextCitation(cluster, citationContext)));
  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledChip
        type="button"
        warning={!resolved}
        aria-label={`Edit citation ${keys.join('; ')}`}
        onClick={() => setIsOpen(true)}
      >
        {label}
      </StyledChip>
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <ManuscriptCitationClusterEditor
            citationKey={citationKey}
            onSave={(nextCitationKey) => {
              onSave(nextCitationKey);
              setIsOpen(false);
            }}
            onRemove={() => onRemove(anchorRef.current)}
          />
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

type ManuscriptCrossRefChipProps = {
  onSave: (refKey: string) => void;
  refKey: string;
};

export const ManuscriptCrossRefChip = ({
  onSave,
  refKey,
}: ManuscriptCrossRefChipProps) => {
  const { assetLookup, isSwitchedOffSection, sectionReferences } =
    useManuscriptEditorContext();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const sectionKey = refKey.toLowerCase().startsWith(SECTION_REFERENCE_PREFIX)
    ? refKey.slice(SECTION_REFERENCE_PREFIX.length)
    : undefined;
  const section =
    sectionKey === undefined
      ? undefined
      : sectionReferences.resolve(sectionKey);
  const asset =
    section === undefined ? resolveAssetKey(refKey, assetLookup) : undefined;
  const isOff =
    (asset !== undefined && isSwitchedOffAsset(asset)) ||
    (sectionKey !== undefined && isSwitchedOffSection(sectionKey));
  const label =
    section === undefined
      ? asset?.crossRefLabel
      : sectionReferences.label(section, false);
  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledChip
        type="button"
        warning={label === undefined || isOff}
        title={
          isOff
            ? `#${refKey} is switched off, so there is nothing to point to in print`
            : undefined
        }
        aria-label={`Edit cross-reference ${refKey}`}
        onClick={() => setIsOpen(true)}
      >
        {label ?? `[#${refKey}]`}
      </StyledChip>
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <ManuscriptCrossRefPicker
            showsSections
            onSelect={(key) => {
              onSave(key);
              setIsOpen(false);
            }}
          />
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

const StyledNoteChip = styled.button`
  background: ${themeCssVariables.color.yellow3};
  border: 1px dashed ${themeCssVariables.color.yellow7};
  border-radius: ${themeCssVariables.border.radius.sm};
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font: inherit;
  font-size: ${themeCssVariables.font.size.sm};
  max-width: 100%;
  padding: 0 ${themeCssVariables.spacing[1]};
  text-align: left;
  white-space: pre-wrap;
`;

const StyledNoteTextarea = styled(StyledResearchTextarea)`
  min-height: 80px;
`;

type ManuscriptNoteChipProps = {
  text: string;
  onSave: (text: string) => void;
};

export const ManuscriptNoteChip = ({
  text,
  onSave,
}: ManuscriptNoteChipProps) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(text);
  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledNoteChip
        type="button"
        aria-label={`Edit note ${text.trim()}`}
        title="A note. It is saved with the section and never printed."
        onClick={() => {
          setDraft(text.trim());
          setIsOpen(true);
        }}
      >
        Note: {text.trim()}
      </StyledNoteChip>
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <StyledNoteTextarea
            aria-label="Note text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <StyledActions>
            <Button
              title="Save note"
              variant="primary"
              accent="blue"
              size="medium"
              onClick={() => {
                onSave(` ${draft.trim()} `);
                setIsOpen(false);
              }}
            />
          </StyledActions>
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

export const Note = createReactInlineContentSpec(
  {
    type: 'note',
    propSchema: { text: { default: '' } },
    content: 'none',
  } as const,
  {
    render: ({ inlineContent, updateInlineContent }) => (
      <ManuscriptNoteChip
        text={inlineContent.props.text}
        onSave={(text) =>
          updateInlineContent({ type: 'note', props: { text } })
        }
      />
    ),
  },
);

export const InlineEquation = createReactInlineContentSpec(
  {
    type: 'inlineEquation',
    propSchema: { latex: { default: '' } },
    content: 'none',
  } as const,
  {
    render: ({ inlineContent, updateInlineContent }) => (
      <InlineEquationNode
        latex={inlineContent.props.latex}
        onSave={(latex) =>
          updateInlineContent({ type: 'inlineEquation', props: { latex } })
        }
      />
    ),
  },
);

export const Citation = createReactInlineContentSpec(
  {
    type: 'citation',
    propSchema: { citationKey: { default: '' } },
    content: 'none',
  } as const,
  {
    render: ({ editor, inlineContent, updateInlineContent }) => (
      <ManuscriptCitationChip
        citationKey={inlineContent.props.citationKey}
        onSave={(citationKey) =>
          updateInlineContent({ type: 'citation', props: { citationKey } })
        }
        onRemove={(element) =>
          replaceInlineNodeWithText(
            editor,
            element,
            citationTokenFromProp(inlineContent.props.citationKey),
          )
        }
      />
    ),
  },
);

export const CrossRef = createReactInlineContentSpec(
  {
    type: 'crossRef',
    propSchema: { refKey: { default: '' } },
    content: 'none',
  } as const,
  {
    render: ({ inlineContent, updateInlineContent }) => (
      <ManuscriptCrossRefChip
        refKey={inlineContent.props.refKey}
        onSave={(refKey) =>
          updateInlineContent({ type: 'crossRef', props: { refKey } })
        }
      />
    ),
  },
);
