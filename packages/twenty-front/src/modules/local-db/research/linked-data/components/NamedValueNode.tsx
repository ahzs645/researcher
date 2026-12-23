import { createReactInlineContentSpec } from '@blocknote/react';
import { useRef, useState } from 'react';

import {
  StyledInlineAnchor,
  StyledPaperChip,
} from '@/local-db/research/components/editor/manuscriptChipStyles';
import { ManuscriptEditorPopover } from '@/local-db/research/components/editor/ManuscriptEditorPopover';
import { NamedValuePicker } from '@/local-db/research/linked-data/components/NamedValuePicker';
import {
  StyledDataCode,
  StyledDataHint,
  StyledDataProblem,
  StyledDataRow,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { ValueStateText } from '@/local-db/research/linked-data/components/ValueText';
import {
  describeValueOrigin,
  type LinkedDataset,
} from '@/local-db/research/linked-data/namedValues';
import { namedValueToken } from '@/local-db/research/paper-text/fillNamedValues';

type NamedValueChipProps = {
  name: string;
  bold?: boolean;
  italic?: boolean;
  onSave: (name: string) => void;
};

// A number in the text, shown as it prints.
export const NamedValueChip = ({
  name,
  bold = false,
  italic = false,
  onSave,
}: NamedValueChipProps) => {
  const { allDatasets, manuscriptId, text } = usePaperData();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const value = text.values.find((candidate) => candidate.name === name);
  const state = text.states.get(name);
  // Outside a paper there is nothing to look the name up in.
  const isPaper = manuscriptId !== '';
  const origin =
    value === undefined
      ? 'This paper has no number of that name.'
      : describeValueOrigin(value, allDatasets as LinkedDataset[]);
  const problem =
    !isPaper || state?.status === 'READY'
      ? null
      : state === undefined
        ? origin
        : state.status === 'STALE'
          ? `Out of date. ${state.reason}`
          : `It has no value. ${state.reason}`;
  const isShown = isPaper && state !== undefined && state.status !== 'MISSING';

  return (
    <StyledInlineAnchor ref={anchorRef} contentEditable={false}>
      <StyledPaperChip
        type="button"
        isWarning={problem !== null}
        style={{
          fontStyle: italic ? 'italic' : undefined,
          fontWeight: bold ? 600 : undefined,
        }}
        title={[name, origin, problem === origin ? null : problem]
          .filter((part) => part !== null)
          .join('\n')}
        aria-label={`Number ${name}${isShown ? `, ${state.text.replace(/<\/?sup>/g, '')}` : ''}${problem === null ? '' : `, ${problem}`}`}
        onClick={() => setIsOpen(true)}
      >
        {isShown ? (
          <ValueStateText state={state} />
        ) : isPaper ? (
          `no value: ${name}`
        ) : (
          namedValueToken(name)
        )}
        {state?.status === 'STALE' ? ' ⚠' : null}
      </StyledPaperChip>
      {isOpen ? (
        <ManuscriptEditorPopover
          anchorRef={anchorRef}
          onClose={() => setIsOpen(false)}
        >
          <StyledDataRow>
            <StyledDataCode>{namedValueToken(name)}</StyledDataCode>
          </StyledDataRow>
          <StyledDataHint>{origin}</StyledDataHint>
          {problem !== null && problem !== origin ? (
            <StyledDataProblem>{problem}</StyledDataProblem>
          ) : null}
          <StyledDataHint>
            To change it, open the Data tab. To use another number here, choose
            it below.
          </StyledDataHint>
          <NamedValuePicker
            onSelect={(nextName) => {
              onSave(nextName);
              setIsOpen(false);
            }}
          />
        </ManuscriptEditorPopover>
      ) : null}
    </StyledInlineAnchor>
  );
};

export const NamedValue = createReactInlineContentSpec(
  {
    type: 'namedValue',
    propSchema: {
      name: { default: '' },
      bold: { default: false },
      italic: { default: false },
    },
    content: 'none',
  } as const,
  {
    render: ({ inlineContent, updateInlineContent }) => (
      <NamedValueChip
        name={inlineContent.props.name}
        bold={inlineContent.props.bold}
        italic={inlineContent.props.italic}
        onSave={(name) =>
          updateInlineContent({
            type: 'namedValue',
            props: { ...inlineContent.props, name },
          })
        }
      />
    ),
  },
);
