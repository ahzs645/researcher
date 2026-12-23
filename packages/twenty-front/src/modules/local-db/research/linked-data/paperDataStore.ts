import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  isLiveRecord,
  readPaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { type FigureLike } from '@/local-db/research/manuscript/manuscriptTypes';
import { PaperChangedError } from '@/local-db/research/replaceCombinedFigures';

import { type LinkedDataset } from './namedValues';
import { parseNamedValues, serializeNamedValues } from './namedValueStore';
import { type NamedValue } from './namedValueTypes';
import {
  renameValueInFormula,
  renameValueInText,
  VALUE_TEXT_FIELDS,
} from './namedValueUses';
import { paperDatasetIds } from './paperDatasetIds';

// The stored paper behind a change to its data, read past the page: what the
// page shows can be a moment old.

export type StoredPaperData = {
  manuscript: DataSourceRecord;
  figures: FigureLike[];
  // The ones the paper uses, and any other that was asked for.
  datasets: LinkedDataset[];
};

export const readStoredPaperData = async (
  database: Dexie,
  manuscriptId: string,
  otherDatasetIds: string[] = [],
): Promise<StoredPaperData> => {
  const records = await readPaperRecords(database, manuscriptId);
  const used = records.dataset ?? [];
  const others: (DataSourceRecord | undefined)[] = await database
    .table('dataset')
    .bulkGet(otherDatasetIds.filter((id) => !used.some((d) => d.id === id)));
  return {
    manuscript: records.manuscript[0],
    figures: (records.figure ?? []) as FigureLike[],
    datasets: [...used, ...others.filter(isLiveRecord)] as LinkedDataset[],
  };
};

export type PaperTextFieldName = 'namedValues' | 'optionalGroups';

// Changes the numbers or groups of a paper from what is stored at that moment,
// so two tabs that each add one end up with both.
export const updatePaperField = (
  database: Dexie,
  manuscriptId: string,
  fieldName: PaperTextFieldName,
  update: (stored: string) => string,
): Promise<void> => {
  const table = database.table<DataSourceRecord, string>('manuscript');
  return database.transaction('rw', table, async () => {
    const manuscript = await table.get(manuscriptId);
    if (!isLiveRecord(manuscript)) {
      throw new Error('This paper is no longer in the workspace.');
    }
    const stored =
      typeof manuscript[fieldName] === 'string' ? manuscript[fieldName] : '';
    const next = update(stored);
    if (next === stored) return;
    await table.put({
      ...manuscript,
      [fieldName]: next,
      updatedAt: new Date().toISOString(),
    });
  });
};

export type DatasetUser = { id: string; name: string };

// The papers that draw or count from a dataset. One that is not open is not
// changed with it: it says so when it is opened.
export const listPapersUsingDataset = async (
  database: Dexie,
  datasetId: string,
): Promise<DatasetUser[]> => {
  const [manuscripts, figures] = await Promise.all([
    database.table<DataSourceRecord, string>('manuscript').toArray(),
    database
      .table<DataSourceRecord, string>('figure')
      .filter(
        (figure) =>
          isLiveRecord(figure) &&
          paperDatasetIds(undefined, [figure]).includes(datasetId),
      )
      .toArray(),
  ]);
  const throughFigures = new Set(
    figures.map(({ manuscriptId }) => manuscriptId),
  );
  return manuscripts
    .filter(
      (manuscript) =>
        isLiveRecord(manuscript) &&
        (throughFigures.has(manuscript.id) ||
          paperDatasetIds(manuscript, []).includes(datasetId)),
    )
    .map(({ id, name }) => ({
      id,
      name: typeof name === 'string' && name !== '' ? name : 'Untitled paper',
    }));
};

const PAPER_TEXT_OBJECT_NAMES = [
  'manuscript',
  'manuscriptSection',
  'figure',
  'reviewerComment',
] as const;

// Adds a number or replaces one. Under a new name, every text and calculation
// that used the old one follows, all together.
export const storeNamedValue = (
  database: Dexie,
  manuscriptId: string,
  value: NamedValue,
  previousName: string | undefined,
): Promise<{ objectName: string; id: string }[]> =>
  database.transaction(
    'rw',
    PAPER_TEXT_OBJECT_NAMES.map((objectName) => database.table(objectName)),
    async () => {
      const changed: { objectName: string; id: string }[] = [];
      const updatedAt = new Date().toISOString();
      const put = async (
        objectName: string,
        record: DataSourceRecord,
        values: Record<string, unknown>,
      ) => {
        await database
          .table(objectName)
          .put({ ...record, ...values, updatedAt });
        changed.push({ objectName, id: record.id });
      };
      const manuscript: DataSourceRecord | undefined = await database
        .table('manuscript')
        .get(manuscriptId);
      if (!isLiveRecord(manuscript)) {
        throw new Error('This paper is no longer in the workspace.');
      }
      const stored = parseNamedValues(manuscript.namedValues as string);
      const isRenamed =
        previousName !== undefined && previousName !== value.name;
      if (
        (previousName === undefined || isRenamed) &&
        stored.some(({ name }) => name === value.name)
      ) {
        throw new PaperChangedError(
          `Another number is called “${value.name}”. Nothing was changed.`,
        );
      }
      const renamed = (record: DataSourceRecord, fields: readonly string[]) =>
        Object.fromEntries(
          fields.flatMap((field) => {
            const text = record[field];
            if (!isRenamed || typeof text !== 'string') return [];
            const next = renameValueInText(text, previousName, value.name);
            return next === text ? [] : [[field, next]];
          }),
        );

      const isStored = stored.some(({ name }) => name === previousName);
      const next = isStored
        ? stored.map((other) =>
            other.name === previousName
              ? value
              : isRenamed
                ? renameValueInFormula(other, previousName, value.name)
                : other,
          )
        : [...stored, value];
      await put('manuscript', manuscript, {
        ...renamed(manuscript, VALUE_TEXT_FIELDS.manuscript),
        namedValues: serializeNamedValues(next),
      });
      if (!isRenamed) return changed;
      for (const objectName of [
        'manuscriptSection',
        'figure',
        'reviewerComment',
      ] as const) {
        const parts: DataSourceRecord[] = await database
          .table(objectName)
          .where('manuscriptId')
          .equals(manuscriptId)
          .toArray();
        for (const part of parts) {
          const values = renamed(part, VALUE_TEXT_FIELDS[objectName]);
          if (Object.keys(values).length > 0) {
            await put(objectName, part, values);
          }
        }
      }
      return changed;
    },
  );
