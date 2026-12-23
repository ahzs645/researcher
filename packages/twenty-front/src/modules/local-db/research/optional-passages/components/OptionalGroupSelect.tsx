import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledDataField,
  StyledDataHint,
  StyledDataInput,
  StyledDataRow,
  StyledDataSelect,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { groupKeyFromName } from '@/local-db/research/optional-passages/optionalGroups';
import { useOptionalGroups } from '@/local-db/research/optional-passages/useOptionalGroups';

type OptionalGroupSelectProps = {
  label: string;
  // What stands for no group.
  emptyLabel?: string;
  // The key of the group the part belongs to.
  value: string | null | undefined;
  onChange: (group: string) => void;
};

const NEW_GROUP = '__NEW_GROUP__';

// Puts a section, figure, table or reference in an optional group.
export const OptionalGroupSelect = ({
  label,
  emptyLabel = 'Always printed',
  value,
  onChange,
}: OptionalGroupSelectProps) => {
  const { groups, isAvailable, addGroup } = useOptionalGroups();
  const [newName, setNewName] = useState<string | null>(null);
  const current = value?.trim() ?? '';
  const group = groups.find(({ key }) => key === current);

  // Papers kept on a server show what is set and cannot change it here.
  if (!isAvailable && current === '') return null;

  const add = async () => {
    const key = await addGroup(newName ?? '');
    if (key === null) return;
    setNewName(null);
    onChange(key);
  };

  return (
    <div>
      <StyledDataField>
        {label}
        <StyledDataSelect
          value={newName !== null ? NEW_GROUP : current}
          disabled={!isAvailable}
          onChange={(event) => {
            if (event.target.value === NEW_GROUP) {
              setNewName('');
              return;
            }
            setNewName(null);
            onChange(event.target.value);
          }}
        >
          <option value="">{emptyLabel}</option>
          {groups.map(({ key, name, isOn }) => (
            <option key={key} value={key}>
              With “{name}”{isOn ? '' : ' (off)'}
            </option>
          ))}
          {current !== '' && group === undefined ? (
            <option value={current}>{current} (no such group)</option>
          ) : null}
          <option value={NEW_GROUP}>A new group…</option>
        </StyledDataSelect>
      </StyledDataField>
      {newName !== null ? (
        <StyledDataRow>
          <StyledDataInput
            aria-label="Name of the new group"
            value={newName}
            autoFocus
            placeholder="Aethalometer"
            onChange={(event) => setNewName(event.target.value)}
          />
          <Button
            title="Add group"
            variant="secondary"
            size="medium"
            disabled={groupKeyFromName(newName) === ''}
            onClick={() => void add()}
          />
        </StyledDataRow>
      ) : null}
      {current !== '' && group?.isOn !== true ? (
        <StyledDataHint role="status">
          Left out of the paper now, because its group is off.
        </StyledDataHint>
      ) : null}
    </div>
  );
};
