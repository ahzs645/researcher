import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledDataField,
  StyledDataHint,
  StyledDataNotice,
  StyledDataRow,
  StyledDataSelect,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import {
  type ColumnMapping,
  type ColumnUse,
} from '@/local-db/research/linked-data/datasetColumns';

type ColumnMappingFormProps = {
  missing: ColumnUse[];
  columns: string[];
  isBusy: boolean;
  onSubmit: (mapping: ColumnMapping) => void;
  onCancel: () => void;
};

// Nothing is chosen beforehand: a column that only looks like the old one
// could hold something else.
export const ColumnMappingForm = ({
  missing,
  columns,
  isBusy,
  onSubmit,
  onCancel,
}: ColumnMappingFormProps) => {
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const isComplete = missing.every(({ column }) => mapping[column]);

  return (
    <StyledDataStack>
      <StyledDataNotice role="status">
        {missing.length === 1
          ? 'The new data have no column of a name this paper uses. Say which one it is now.'
          : 'The new data lack some columns this paper uses. Say which ones they are now.'}{' '}
        If there is none, cancel: the paper stays as it is.
      </StyledDataNotice>
      {missing.map(({ column, usedBy }) => (
        <StyledDataField key={column}>
          <span>
            “{column}” is now
            <StyledDataHint>Used by {usedBy.join(', ')}</StyledDataHint>
          </span>
          <StyledDataSelect
            value={mapping[column] ?? ''}
            onChange={(event) =>
              setMapping({ ...mapping, [column]: event.target.value })
            }
          >
            <option value="">Choose a column…</option>
            {columns.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
      ))}
      <StyledDataRow>
        <Button
          title="Show what changes"
          variant="primary"
          accent="blue"
          size="medium"
          disabled={!isComplete || isBusy}
          onClick={() => onSubmit(mapping)}
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          onClick={onCancel}
        />
      </StyledDataRow>
    </StyledDataStack>
  );
};
