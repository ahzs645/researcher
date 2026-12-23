import { useMemo, useState } from 'react';

import {
  StyledPickerList,
  StyledPickerSearch,
} from '@/local-db/research/components/editor/ManuscriptEditorPickers';
import {
  StyledPickerItem,
  StyledPickerItemMeta,
} from '@/local-db/research/components/editor/manuscriptPickerStyles';
import {
  StyledDataHint,
  StyledDataProblem,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { ValueStateText } from '@/local-db/research/linked-data/components/ValueText';
import {
  describeValueOrigin,
  type LinkedDataset,
} from '@/local-db/research/linked-data/namedValues';

type NamedValuePickerProps = {
  onSelect: (name: string) => void;
};

export const NamedValuePicker = ({ onSelect }: NamedValuePickerProps) => {
  const { allDatasets, text } = usePaperData();
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return text.values.filter(({ name }) =>
      name.toLowerCase().includes(wanted),
    );
  }, [query, text.values]);

  return (
    <>
      <StyledPickerSearch
        autoFocus
        aria-label="Search numbers"
        placeholder="Search numbers by name"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {text.values.length === 0 ? (
        <StyledDataHint>
          This paper has no numbers yet. Add them in the Data tab.
        </StyledDataHint>
      ) : null}
      <StyledPickerList>
        {found.map((value) => {
          const state = text.states.get(value.name);
          return (
            <StyledPickerItem
              key={value.name}
              type="button"
              onClick={() => onSelect(value.name)}
            >
              <strong>
                <ValueStateText state={state} />
              </strong>{' '}
              {value.name}
              <StyledPickerItemMeta>
                {describeValueOrigin(value, allDatasets as LinkedDataset[])}
              </StyledPickerItemMeta>
              {state !== undefined && state.status !== 'READY' ? (
                <StyledDataProblem>{state.reason}</StyledDataProblem>
              ) : null}
            </StyledPickerItem>
          );
        })}
      </StyledPickerList>
    </>
  );
};
