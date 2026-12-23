import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledDataField,
  StyledDataHint,
  StyledDataInput,
  StyledDataProblem,
  StyledDataRow,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { OptionalGroupSelect } from '@/local-db/research/optional-passages/components/OptionalGroupSelect';
import { groupKeyFromName } from '@/local-db/research/optional-passages/optionalGroups';
import { type PassageTarget } from '@/local-db/research/optional-passages/components/editOptionalPassage';
import { useOptionalGroups } from '@/local-db/research/optional-passages/useOptionalGroups';

type OptionalPassagePickerProps = {
  initial?: PassageTarget;
  // A name for the passage, from its first words.
  suggestedName?: string;
  submitLabel: string;
  onSubmit: (target: PassageTarget) => void;
};

export const OptionalPassagePicker = ({
  initial,
  suggestedName = '',
  submitLabel,
  onSubmit,
}: OptionalPassagePickerProps) => {
  const { groups, isAvailable } = useOptionalGroups();
  const [group, setGroup] = useState(
    initial?.group ?? (groups.length === 1 ? groups[0].key : ''),
  );
  const [name, setName] = useState(initial?.passage ?? suggestedName);
  const [wordsWhileOff, setWordsWhileOff] = useState(
    initial === undefined ? '' : initial.wordsWhileOff,
  );
  const passage = groupKeyFromName(name);

  if (!isAvailable) {
    return (
      <StyledDataProblem>
        Optional passages need a paper that is kept in this browser.
      </StyledDataProblem>
    );
  }
  return (
    <>
      <OptionalGroupSelect
        label="Group"
        emptyLabel="Choose a group…"
        value={group}
        onChange={setGroup}
      />
      <StyledDataField>
        Name of the passage
        <StyledDataInput
          value={name}
          placeholder="limitations"
          onChange={(event) => setName(event.target.value)}
        />
      </StyledDataField>
      {wordsWhileOff !== undefined ? (
        <StyledDataField>
          Print this in its place while the group is off
          <StyledDataInput
            value={wordsWhileOff}
            placeholder="Nothing"
            onChange={(event) => setWordsWhileOff(event.target.value)}
          />
        </StyledDataField>
      ) : (
        <StyledDataHint>
          What prints in its place while the group is off stands between the
          first two marks. Edit it there.
        </StyledDataHint>
      )}
      <StyledDataRow>
        <Button
          title={submitLabel}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={group === '' || passage === ''}
          onClick={() => onSubmit({ group, passage, wordsWhileOff })}
        />
      </StyledDataRow>
    </>
  );
};
