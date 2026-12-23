import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import {
  linkColumnNames,
  type SeriesLink,
} from '@/local-db/research/linked-data/chartLinkTypes';
import { ColumnSelect } from '@/local-db/research/linked-data/components/ColumnSelect';
import { ErrorColumnFields } from '@/local-db/research/linked-data/components/ErrorColumnFields';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataRow,
  StyledDataSelect,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { RowFiltersEditor } from '@/local-db/research/linked-data/components/RowFiltersEditor';
import { readDatasetTable } from '@/local-db/research/linked-data/dataTable';
import { useDatasetTables } from '@/local-db/research/linked-data/hooks/useDatasetTables';

type SeriesLinkFormProps = {
  link: SeriesLink;
  // Bars are placed by the names in a column, not by a number.
  hasCategories: boolean;
  // Such a chart draws neither X errors nor a third variable.
  isStacked: boolean;
  isBusy: boolean;
  onSubmit: (link: SeriesLink) => void;
  onCancel: () => void;
};

export const SeriesLinkForm = ({
  link,
  hasCategories,
  isStacked,
  isBusy,
  onSubmit,
  onCancel,
}: SeriesLinkFormProps) => {
  const { allDatasets } = usePaperData();
  const [draft, setDraft] = useState(link);
  const datasets = useDatasetTables(draft.datasetId);
  const dataset = datasets.find(({ id }) => id === draft.datasetId);
  const table = dataset === undefined ? undefined : readDatasetTable(dataset);
  const isComplete =
    table !== undefined &&
    draft.x !== '' &&
    draft.y !== '' &&
    linkColumnNames(draft).every((column) => table.columns.includes(column));

  return (
    <StyledDataStack>
      <StyledDataFields>
        <StyledDataField>
          Data
          <StyledDataSelect
            value={draft.datasetId}
            onChange={(event) =>
              setDraft({
                ...draft,
                datasetId: event.target.value,
                x: '',
                y: '',
                xError: undefined,
                yError: undefined,
                color: undefined,
                filters: [],
              })
            }
          >
            <option value="">Choose the data…</option>
            {allDatasets.map(({ id, name }) => (
              <option key={id} value={id}>
                {name || 'Untitled data'}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
        {table !== undefined ? (
          <>
            <ColumnSelect
              label={hasCategories ? 'Names of the bars' : 'X'}
              columns={table.columns}
              value={draft.x}
              onChange={(x) => setDraft({ ...draft, x })}
            />
            <ColumnSelect
              label={hasCategories ? 'Height' : 'Y'}
              columns={table.columns}
              value={draft.y}
              onChange={(y) => setDraft({ ...draft, y })}
            />
          </>
        ) : null}
      </StyledDataFields>
      {allDatasets.length === 0 ? (
        <StyledDataHint>
          There are no data yet. Add some in the Data tab first.
        </StyledDataHint>
      ) : null}
      {table !== undefined ? (
        <>
          <ErrorColumnFields
            axis="Y"
            columns={table.columns}
            error={draft.yError}
            onChange={(yError) => setDraft({ ...draft, yError })}
          />
          {!hasCategories && !isStacked ? (
            <>
              <ErrorColumnFields
                axis="X"
                columns={table.columns}
                error={draft.xError}
                onChange={(xError) => setDraft({ ...draft, xError })}
              />
              <StyledDataFields>
                <ColumnSelect
                  label="Colour the points by"
                  columns={table.columns}
                  value={draft.color ?? ''}
                  emptyLabel="Nothing"
                  onChange={(color) =>
                    setDraft({ ...draft, color: color || undefined })
                  }
                />
              </StyledDataFields>
            </>
          ) : null}
          <RowFiltersEditor
            table={table}
            filters={draft.filters}
            onChange={(filters) => setDraft({ ...draft, filters })}
          />
        </>
      ) : null}
      <StyledDataRow>
        <Button
          title={isBusy ? 'Working it out…' : 'Show what changes'}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={!isComplete || isBusy}
          onClick={() => onSubmit(draft)}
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
