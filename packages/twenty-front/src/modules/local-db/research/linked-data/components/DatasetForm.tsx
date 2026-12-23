import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { ResearchFileButton } from '@/local-db/research/components/interface/ResearchFileButton';
import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';
import {
  StyledDataField,
  StyledDataFields,
  StyledDataHint,
  StyledDataInput,
  StyledDataProblem,
  StyledDataRow,
  StyledDataStack,
  StyledDataText,
  StyledDataTextarea,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { DataTableView } from '@/local-db/research/linked-data/components/DataTableView';
import { type DatasetDraft } from '@/local-db/research/linked-data/datasetFields';
import {
  type DataTable,
  DataTableError,
  parseTableText,
  readTableFile,
} from '@/local-db/research/linked-data/dataTable';

type DatasetFormProps = {
  // The dataset the new data are for. Absent when data are added.
  replaced?: { name: string; sourceNote: string };
  submitLabel: string;
  isBusy: boolean;
  onSubmit: (draft: DatasetDraft) => void;
  onCancel: () => void;
};

const PREVIEW_ROW_COUNT = 5;

const localDateOf = (time: number): string => {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
};

const describeTableError = (error: unknown): string =>
  error instanceof DataTableError
    ? error.message
    : 'This could not be read as a table.';

export const DatasetForm = ({
  replaced,
  submitLabel,
  isBusy,
  onSubmit,
  onCancel,
}: DatasetFormProps) => {
  const [name, setName] = useState(replaced?.name ?? '');
  const [pasted, setPasted] = useState('');
  const [table, setTable] = useState<DataTable | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState('');
  const [sourceNote, setSourceNote] = useState(replaced?.sourceNote ?? '');
  const [dataDate, setDataDate] = useState('');

  useManuscriptDraft({
    source: 'dataset-form',
    value: [table?.rows.length, name, sourceNote, dataDate].join(),
    isDirty: table !== null,
  });

  const takeText = (text: string) => {
    setPasted(text);
    setSourceFileName('');
    setNote(null);
    setProblem(null);
    if (text.trim() === '') {
      setTable(null);
      return;
    }
    try {
      setTable(parseTableText(text));
    } catch (error) {
      setTable(null);
      setProblem(describeTableError(error));
    }
  };

  const takeFile = async (file: File) => {
    setPasted('');
    setProblem(null);
    setNote(null);
    try {
      const read = await readTableFile(file);
      setTable(read.table);
      setNote(read.note ?? null);
      setSourceFileName(file.name);
      setDataDate(localDateOf(file.lastModified));
      if (name.trim() === '') setName(file.name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      setTable(null);
      setSourceFileName('');
      setProblem(`${file.name}: ${describeTableError(error)}`);
    }
  };

  const hasRows = table !== null && table.rows.length > 0;

  return (
    <StyledDataStack>
      <StyledDataRow>
        <ResearchFileButton
          title="Choose a CSV, TSV or Excel file…"
          accept=".csv,.tsv,.txt,.tab,.xlsx,.xlsm,.xls,.ods,text/csv,text/tab-separated-values"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) void takeFile(file);
          }}
        />
        {sourceFileName !== '' ? (
          <StyledDataText>{sourceFileName}</StyledDataText>
        ) : null}
      </StyledDataRow>
      <StyledDataField>
        Or paste the table, with its column names in the first row
        <StyledDataTextarea
          value={pasted}
          spellCheck={false}
          placeholder={'site,date,value\nNorth,2023-01-05,12.4'}
          onChange={(event) => takeText(event.target.value)}
        />
      </StyledDataField>
      {problem !== null ? (
        <StyledDataProblem role="alert">{problem}</StyledDataProblem>
      ) : null}
      {table !== null ? (
        <>
          <DataTableView
            table={table}
            label="The first rows of the new data"
            rowCount={PREVIEW_ROW_COUNT}
          />
          {note !== null ? <StyledDataHint>{note}</StyledDataHint> : null}
          {!hasRows ? (
            <StyledDataProblem role="alert">
              There are column names but no rows.
            </StyledDataProblem>
          ) : null}
        </>
      ) : null}
      <StyledDataFields>
        <StyledDataField>
          Name
          <StyledDataInput
            value={name}
            placeholder="Untitled data"
            onChange={(event) => setName(event.target.value)}
          />
        </StyledDataField>
        <StyledDataField>
          Date of the data
          <StyledDataInput
            type="date"
            value={dataDate}
            onChange={(event) => setDataDate(event.target.value)}
          />
        </StyledDataField>
        <StyledDataField>
          Where they come from
          <StyledDataInput
            value={sourceNote}
            placeholder="Laboratory, download page, DOI…"
            onChange={(event) => setSourceNote(event.target.value)}
          />
        </StyledDataField>
      </StyledDataFields>
      <StyledDataRow>
        <Button
          title={submitLabel}
          variant="primary"
          accent="blue"
          size="medium"
          disabled={!hasRows || isBusy}
          onClick={() => {
            if (table === null) return;
            onSubmit({ name, table, sourceFileName, sourceNote, dataDate });
          }}
        />
        <Button
          title="Cancel"
          variant="secondary"
          size="medium"
          disabled={isBusy}
          onClick={onCancel}
        />
      </StyledDataRow>
    </StyledDataStack>
  );
};
