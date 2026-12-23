import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconDotsVertical } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { DataTableView } from '@/local-db/research/linked-data/components/DataTableView';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataInput,
  StyledDataItem,
  StyledDataName,
  StyledDataProblem,
  StyledDataRow,
  StyledDataSpacer,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { NewChartForm } from '@/local-db/research/linked-data/components/NewChartForm';
import { ReplaceDataPanel } from '@/local-db/research/linked-data/components/ReplaceDataPanel';
import { listDatasetUsers } from '@/local-db/research/linked-data/datasetColumns';
import {
  datasetTableText,
  readDatasetTable,
  writeDataTable,
} from '@/local-db/research/linked-data/dataTable';
import { usePaperDataChange } from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';

type DatasetListItemProps = {
  // Without its table when this paper does not use it; that is read on demand.
  dataset: LinkedDataset;
  isUsedHere: boolean;
  onSaveDetails: (
    datasetId: string,
    details: Record<string, string>,
  ) => Promise<void>;
};

// Text buttons, whose words line up with the text above them.
const StyledItemActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]};
  margin-left: calc(-1px - ${themeCssVariables.spacing[2]});
`;

type OpenPart = 'NONE' | 'TABLE' | 'REPLACE' | 'DETAILS' | 'CHART';

export const DatasetListItem = ({
  dataset,
  isUsedHere,
  onSaveDetails,
}: DatasetListItemProps) => {
  const { figures, text } = usePaperData();
  const { isAvailable, readDataset } = usePaperDataChange();
  const [openPart, setOpenPart] = useState<OpenPart>('NONE');
  const [readRecord, setReadRecord] = useState<LinkedDataset | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});
  const shown = isUsedHere ? dataset : (readRecord ?? dataset);
  const name = shown.name?.trim() || 'Untitled data';
  const table = readDatasetTable(shown);
  const hasTable = datasetTableText(shown) !== undefined;
  const users = listDatasetUsers(dataset.id, figures, text.values);

  const open = async (part: OpenPart) => {
    if (openPart === part) {
      setOpenPart('NONE');
      return;
    }
    if (!isUsedHere && readRecord === null) {
      const record = await readDataset(dataset.id);
      if (record === undefined) return;
      setReadRecord(record as LinkedDataset);
      setDetails({});
    }
    setOpenPart(part);
  };

  const download = () => {
    if (table === undefined) return;
    downloadExportFile({
      filename: `${name.replace(/[^\w.-]+/g, '-')}.csv`,
      mimeType: 'text/csv;charset=utf-8',
      content: writeDataTable(table),
    });
  };

  const detailInput = (
    key: 'name' | 'dataDate' | 'sourceNote',
    label: string,
    type = 'text',
  ) => (
    <StyledDataField>
      {label}
      <StyledDataInput
        type={type}
        value={details[key] ?? shown[key] ?? ''}
        onChange={(event) =>
          setDetails({ ...details, [key]: event.target.value })
        }
      />
    </StyledDataField>
  );

  return (
    <StyledDataItem>
      <StyledDataRow>
        <StyledDataName>{name}</StyledDataName>
        <StyledDataSpacer />
        <ResearchMenu
          title="More actions"
          ariaLabel={`More actions for ${name}`}
          Icon={IconDotsVertical}
          isIconOnly
          level="text"
          items={[
            {
              id: 'details',
              title: openPart === 'DETAILS' ? 'Close details' : 'Edit details',
              onSelect: () => void open('DETAILS'),
            },
            {
              id: 'csv',
              title: 'Download CSV',
              disabled: table === undefined,
              hint:
                table === undefined
                  ? 'Show the table first, so that it is read'
                  : undefined,
              onSelect: download,
            },
          ]}
        />
      </StyledDataRow>
      <StyledDataHint>
        {[
          table === undefined
            ? null
            : `${table.rows.length} rows, ${table.columns.length} columns`,
          shown.sourceFileName || null,
          shown.dataDate ? `data of ${shown.dataDate}` : null,
          shown.sourceNote || null,
          shown.contentHash
            ? `SHA-256 ${shown.contentHash.slice(0, 12)}…`
            : null,
        ]
          .filter((part) => part !== null)
          .join(' · ')}
      </StyledDataHint>
      {users.length > 0 ? (
        <StyledDataHint>Used by {users.join(', ')}</StyledDataHint>
      ) : isUsedHere ? (
        <StyledDataHint>
          A chart was made from these data once, but nothing is linked to them.
        </StyledDataHint>
      ) : null}
      {(isUsedHere || readRecord !== null) && !hasTable ? (
        <StyledDataProblem>
          This dataset holds no table yet. Use “Replace data” to give it one.
        </StyledDataProblem>
      ) : null}
      <StyledItemActions>
        <Button
          title={openPart === 'REPLACE' ? 'Close' : 'Replace data…'}
          variant="tertiary"
          size="small"
          disabled={!isAvailable}
          onClick={() => void open('REPLACE')}
        />
        <Button
          title={openPart === 'CHART' ? 'Close chart' : 'Draw a chart…'}
          variant="tertiary"
          size="small"
          disabled={!isAvailable}
          onClick={() => void open('CHART')}
        />
        <Button
          title={openPart === 'TABLE' ? 'Hide table' : 'Show table'}
          variant="tertiary"
          size="small"
          onClick={() => void open('TABLE')}
        />
      </StyledItemActions>
      {openPart === 'TABLE' && table !== undefined ? (
        <DataTableView table={table} label={`Table of ${name}`} />
      ) : null}
      {openPart === 'CHART' && table !== undefined ? (
        <NewChartForm
          dataset={shown}
          columns={table.columns}
          onClose={() => setOpenPart('NONE')}
        />
      ) : null}
      {openPart === 'REPLACE' ? (
        <ReplaceDataPanel
          dataset={{
            id: dataset.id,
            name,
            sourceNote: shown.sourceNote ?? '',
          }}
          onClose={() => {
            setReadRecord(null);
            setOpenPart('NONE');
          }}
        />
      ) : null}
      {openPart === 'DETAILS' ? (
        <>
          <StyledDataFields>
            {detailInput('name', 'Name')}
            {detailInput('dataDate', 'Date of the data', 'date')}
            {detailInput('sourceNote', 'Where they come from')}
          </StyledDataFields>
          <StyledDataRow>
            <Button
              title="Save details"
              variant="primary"
              accent="blue"
              size="medium"
              disabled={Object.keys(details).length === 0}
              onClick={() =>
                void onSaveDetails(dataset.id, details).then(() => {
                  setDetails({});
                  setReadRecord(null);
                  setOpenPart('NONE');
                })
              }
            />
          </StyledDataRow>
        </>
      ) : null}
    </StyledDataItem>
  );
};
