import { ColumnSelect } from '@/local-db/research/linked-data/components/ColumnSelect';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataInput,
  StyledDataSelect,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { RowFiltersEditor } from '@/local-db/research/linked-data/components/RowFiltersEditor';
import {
  DATA_STATISTIC_LABELS,
  DATA_STATISTICS,
  type DataStatistic,
} from '@/local-db/research/linked-data/dataStatistics';
import { readDatasetTable } from '@/local-db/research/linked-data/dataTable';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { type NamedValueSource } from '@/local-db/research/linked-data/namedValueTypes';

type DatasetSource = Extract<NamedValueSource, { kind: 'DATASET' }>;

type DatasetValueFieldsProps = {
  source: DatasetSource;
  datasets: LinkedDataset[];
  onChange: (source: DatasetSource) => void;
};

export const DatasetValueFields = ({
  source,
  datasets,
  onChange,
}: DatasetValueFieldsProps) => {
  const { allDatasets } = usePaperData();
  const dataset = datasets.find(({ id }) => id === source.datasetId);
  const table = dataset === undefined ? undefined : readDatasetTable(dataset);

  return (
    <StyledDataStack>
      <StyledDataFields>
        <StyledDataField>
          Data
          <StyledDataSelect
            value={source.datasetId}
            onChange={(event) =>
              onChange({
                kind: 'DATASET',
                datasetId: event.target.value,
                statistic: source.statistic,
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
        <StyledDataField>
          What to work out
          <StyledDataSelect
            value={source.statistic}
            onChange={(event) =>
              onChange({
                ...source,
                statistic: event.target.value as DataStatistic,
              })
            }
          >
            {DATA_STATISTICS.map((statistic) => (
              <option key={statistic} value={statistic}>
                {DATA_STATISTIC_LABELS[statistic]}
              </option>
            ))}
          </StyledDataSelect>
        </StyledDataField>
        {source.statistic === 'PERCENTILE' ? (
          <StyledDataField>
            Percentile
            <StyledDataInput
              type="number"
              min={0}
              max={100}
              step="any"
              value={source.percentile ?? ''}
              onChange={(event) =>
                onChange({
                  ...source,
                  percentile:
                    event.target.value === ''
                      ? undefined
                      : Number(event.target.value),
                })
              }
            />
          </StyledDataField>
        ) : null}
        {table !== undefined ? (
          <ColumnSelect
            label="Column"
            columns={table.columns}
            value={source.column ?? ''}
            emptyLabel={
              source.statistic === 'COUNT' ? 'Rows, not a column' : undefined
            }
            onChange={(column) =>
              onChange({ ...source, column: column || undefined })
            }
          />
        ) : null}
      </StyledDataFields>
      {dataset !== undefined && table === undefined ? (
        <StyledDataHint>These data hold no table yet.</StyledDataHint>
      ) : null}
      {table !== undefined ? (
        <>
          {source.statistic === 'CELL' ? (
            <StyledDataHint>
              Add row filters until one row is left.
            </StyledDataHint>
          ) : null}
          <RowFiltersEditor
            table={table}
            filters={source.filters ?? []}
            onChange={(filters) =>
              onChange({
                ...source,
                filters: filters.length === 0 ? undefined : filters,
              })
            }
          />
        </>
      ) : null}
    </StyledDataStack>
  );
};
