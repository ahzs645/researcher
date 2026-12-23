import {
  StyledDataField,
  StyledDataSelect,
} from '@/local-db/research/linked-data/components/paperDataStyles';

type ColumnSelectProps = {
  label: string;
  columns: string[];
  value: string;
  // What stands for no column, where that is allowed.
  emptyLabel?: string;
  onChange: (column: string) => void;
};

export const ColumnSelect = ({
  label,
  columns,
  value,
  emptyLabel,
  onChange,
}: ColumnSelectProps) => (
  <StyledDataField>
    {label}
    <StyledDataSelect
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{emptyLabel ?? 'Choose a column…'}</option>
      {value !== '' && !columns.includes(value) ? (
        <option value={value}>{value} (not in these data)</option>
      ) : null}
      {columns.map((column) => (
        <option key={column} value={column}>
          {column}
        </option>
      ))}
    </StyledDataSelect>
  </StyledDataField>
);
