import { Button } from 'twenty-ui/input';

import {
  StyledDataHint,
  StyledDataInput,
  StyledDataItem,
  StyledDataRow,
  StyledDataFields,
  StyledDataSelect,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import {
  FILTER_OPERATOR_LABELS,
  FILTER_OPERATORS,
  type FilterOperator,
  filterNeedsValue,
  type RowFilter,
  selectRows,
} from '@/local-db/research/linked-data/dataFilters';
import { type DataTable } from '@/local-db/research/linked-data/dataTable';

type RowFiltersEditorProps = {
  table: DataTable;
  filters: RowFilter[];
  onChange: (filters: RowFilter[]) => void;
};

export const RowFiltersEditor = ({
  table,
  filters,
  onChange,
}: RowFiltersEditorProps) => {
  const replace = (index: number, change: Partial<RowFilter>) =>
    onChange(
      filters.map((filter, place) =>
        place === index ? { ...filter, ...change } : filter,
      ),
    );
  const selection = selectRows(table, filters);

  return (
    <StyledDataStack>
      {filters.map((filter, index) => (
        <StyledDataItem as="div" key={index}>
          <StyledDataFields>
            <StyledDataSelect
              aria-label={`Filter ${index + 1}, column`}
              value={filter.column}
              onChange={(event) =>
                replace(index, { column: event.target.value })
              }
            >
              {!table.columns.includes(filter.column) ? (
                <option value={filter.column}>
                  {filter.column || 'Choose a column…'}
                </option>
              ) : null}
              {table.columns.map((column) => (
                <option key={column} value={column}>
                  {column}
                </option>
              ))}
            </StyledDataSelect>
            <StyledDataSelect
              aria-label={`Filter ${index + 1}, comparison`}
              value={filter.operator}
              onChange={(event) =>
                replace(index, {
                  operator: event.target.value as FilterOperator,
                })
              }
            >
              {FILTER_OPERATORS.map((operator) => (
                <option key={operator} value={operator}>
                  {FILTER_OPERATOR_LABELS[operator]}
                </option>
              ))}
            </StyledDataSelect>
            {filterNeedsValue(filter.operator) ? (
              <StyledDataInput
                aria-label={`Filter ${index + 1}, value`}
                value={filter.value ?? ''}
                onChange={(event) =>
                  replace(index, { value: event.target.value })
                }
              />
            ) : null}
            <Button
              title="Remove filter"
              variant="tertiary"
              size="small"
              onClick={() =>
                onChange(filters.filter((_, place) => place !== index))
              }
            />
          </StyledDataFields>
        </StyledDataItem>
      ))}
      <StyledDataRow>
        <Button
          title="Add a row filter"
          variant="secondary"
          size="medium"
          onClick={() =>
            onChange([
              ...filters,
              { column: table.columns[0] ?? '', operator: 'EQUALS', value: '' },
            ])
          }
        />
        <StyledDataHint role="status">
          {'problem' in selection
            ? selection.problem
            : `${selection.rows.length} of ${table.rows.length} rows are used`}
        </StyledDataHint>
      </StyledDataRow>
    </StyledDataStack>
  );
};
