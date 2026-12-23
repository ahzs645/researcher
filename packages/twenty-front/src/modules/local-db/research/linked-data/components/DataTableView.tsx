import { StyledDataHint, StyledDataTableFrame } from './paperDataStyles';
import { type DataTable } from '@/local-db/research/linked-data/dataTable';

const SHOWN_ROW_COUNT = 50;

type DataTableViewProps = {
  table: DataTable;
  label: string;
  rowCount?: number;
};

export const DataTableView = ({
  table,
  label,
  rowCount = SHOWN_ROW_COUNT,
}: DataTableViewProps) => (
  <>
    <StyledDataTableFrame tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.slice(0, rowCount).map((row, index) => (
            <tr key={index}>
              {row.map((cell, place) => (
                <td key={place} title={cell}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </StyledDataTableFrame>
    <StyledDataHint>
      {table.rows.length} rows, {table.columns.length} columns
      {table.rows.length > rowCount ? `. The first ${rowCount} are shown.` : ''}
    </StyledDataHint>
  </>
);
