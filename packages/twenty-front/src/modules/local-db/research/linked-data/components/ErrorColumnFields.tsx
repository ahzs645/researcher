import { type ErrorColumns } from '@/local-db/research/linked-data/chartLinkTypes';
import { ColumnSelect } from '@/local-db/research/linked-data/components/ColumnSelect';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataSelect,
} from '@/local-db/research/linked-data/components/paperDataStyles';

type ErrorColumnFieldsProps = {
  axis: 'X' | 'Y';
  columns: string[];
  error: ErrorColumns | undefined;
  onChange: (error: ErrorColumns | undefined) => void;
};

const emptyError = (kind: string): ErrorColumns | undefined => {
  switch (kind) {
    case 'EVEN':
      return { kind, column: '' };
    case 'UNEVEN':
      return { kind, below: '', above: '' };
    case 'ENDS':
      return { kind, low: '', high: '' };
    default:
      return undefined;
  }
};

export const ErrorColumnFields = ({
  axis,
  columns,
  error,
  onChange,
}: ErrorColumnFieldsProps) => (
  <StyledDataFields>
    <StyledDataField>
      {axis} errors
      <StyledDataSelect
        value={error?.kind ?? ''}
        onChange={(event) => onChange(emptyError(event.target.value))}
      >
        <option value="">None</option>
        <option value="EVEN">One column, the same both ways</option>
        <option value="UNEVEN">Two columns, distance below and above</option>
        <option value="ENDS">Two columns, the ends of the interval</option>
      </StyledDataSelect>
    </StyledDataField>
    {error?.kind === 'EVEN' ? (
      <ColumnSelect
        label="Distance either side"
        columns={columns}
        value={error.column}
        onChange={(column) => onChange({ ...error, column })}
      />
    ) : error?.kind === 'UNEVEN' ? (
      <>
        <ColumnSelect
          label="Distance below"
          columns={columns}
          value={error.below}
          onChange={(below) => onChange({ ...error, below })}
        />
        <ColumnSelect
          label="Distance above"
          columns={columns}
          value={error.above}
          onChange={(above) => onChange({ ...error, above })}
        />
      </>
    ) : error?.kind === 'ENDS' ? (
      <>
        <ColumnSelect
          label="Lower end"
          columns={columns}
          value={error.low}
          onChange={(low) => onChange({ ...error, low })}
        />
        <ColumnSelect
          label="Upper end"
          columns={columns}
          value={error.high}
          onChange={(high) => onChange({ ...error, high })}
        />
      </>
    ) : null}
  </StyledDataFields>
);
