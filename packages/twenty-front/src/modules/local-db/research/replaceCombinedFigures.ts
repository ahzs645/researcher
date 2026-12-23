import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  combineFitFigures,
  moveFitValues,
} from '@/local-db/research/linked-data/moveFigureLinks';
import { countWords } from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  type CombinedPart,
  rewriteCombinedReferences,
} from '@/local-db/research/manuscript/manuscriptFigureCombine';
import { FIGURE_KEY_TEXT_FIELDS } from '@/local-db/research/manuscript/manuscriptFigureKeyRewrite';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';

type ChangedRecord = {
  objectName: string;
  before: DataSourceRecord;
  after: DataSourceRecord;
};

const isLive = ({ deletedAt }: DataSourceRecord): boolean =>
  deletedAt === null || deletedAt === undefined;

const keyOf = ({ id, refKey }: { id: string; refKey?: unknown }): string =>
  typeof refKey === 'string' && refKey.trim().length > 0 ? refKey.trim() : id;

const orderOf = ({ orderIndex }: DataSourceRecord): number =>
  typeof orderIndex === 'number' ? orderIndex : 0;

const tablesOf = (database: Dexie) =>
  [
    'figure',
    'manuscriptSection',
    'manuscript',
    REVIEWER_COMMENT_OBJECT_NAME,
  ].map((name) => database.table<DataSourceRecord, string>(name));

export class PaperChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaperChangedError';
  }
}

// Puts a combined figure, already stored, in the place of its parts: every
// text that cites a part cites the panel instead, and the parts are deleted.
// One transaction over what is stored now, so all of it changes or none does.
// Returns the changed records, for restoreCombinedFigures.
export const replaceCombinedFigures = async ({
  database,
  manuscriptId,
  combinedKey,
  combinedId,
  parts,
}: {
  database: Dexie;
  manuscriptId: string;
  combinedKey: string;
  combinedId: string;
  parts: CombinedPart[];
}): Promise<ChangedRecord[]> => {
  const [figureTable, sectionTable, manuscriptTable, replyTable] =
    tablesOf(database);

  return database.transaction(
    'rw',
    [figureTable, sectionTable, manuscriptTable, replyTable],
    async () => {
      const inPaper = async (table: typeof figureTable) =>
        (
          await table.where('manuscriptId').equals(manuscriptId).toArray()
        ).filter(isLive);
      const figures = await inPaper(figureTable);
      const partIds = new Set(parts.map(({ figure }) => figure.id));
      for (const { figure } of parts) {
        const stored = figures.find(({ id }) => id === figure.id);
        // The panels were drawn from what the page had loaded.
        if (stored?.diagramSource !== figure.diagramSource) {
          throw new PaperChangedError(
            'One of the charts was changed in the meantime.',
          );
        }
      }
      const otherKeys = figures.filter(({ id }) => !partIds.has(id)).map(keyOf);
      const updatedAt = new Date().toISOString();
      const changed: ChangedRecord[] = [];
      const store = async (
        objectName: string,
        table: typeof figureTable,
        before: DataSourceRecord,
        changes: Record<string, unknown>,
      ) => {
        const after = { ...before, ...changes, updatedAt };
        await table.put(after);
        changed.push({ objectName, before, after });
      };

      const moveFits = combineFitFigures(
        parts.map(({ figure, panelCount }) => ({
          figureKey: keyOf(figure),
          panelCount,
        })),
        combinedKey,
      );
      let isPlaced = false;
      const rewrite = async (
        objectName: string,
        table: typeof figureTable,
        records: DataSourceRecord[],
      ) => {
        for (const record of records) {
          const changes: Record<string, unknown> = {};
          const namedValues = moveFitValues(record.namedValues, moveFits);
          if (namedValues !== null) changes.namedValues = namedValues;
          for (const field of FIGURE_KEY_TEXT_FIELDS[objectName] ?? []) {
            const value = record[field];
            if (typeof value !== 'string') continue;
            const next = rewriteCombinedReferences({
              text: value,
              parts,
              combinedKey,
              otherKeys,
              isPlaced,
            });
            isPlaced = next.isPlaced;
            if (next.text !== value) changes[field] = next.text;
          }
          if (Object.keys(changes).length === 0) continue;
          await store(objectName, table, record, {
            ...changes,
            ...(typeof changes.content === 'string'
              ? { wordCount: countWords(changes.content) }
              : {}),
          });
        }
      };

      await rewrite(
        'manuscriptSection',
        sectionTable,
        (await inPaper(sectionTable)).sort(
          (one, other) => orderOf(one) - orderOf(other),
        ),
      );
      const manuscript = await manuscriptTable.get(manuscriptId);
      if (manuscript !== undefined) {
        await rewrite('manuscript', manuscriptTable, [manuscript]);
      }
      await rewrite(
        REVIEWER_COMMENT_OBJECT_NAME,
        replyTable,
        await inPaper(replyTable),
      );
      await rewrite(
        'figure',
        figureTable,
        figures.filter(({ id }) => !partIds.has(id) && id !== combinedId),
      );
      const combined = await figureTable.get(combinedId);
      if (combined !== undefined) {
        await rewrite('figure', figureTable, [combined]);
      }
      for (const figure of figures) {
        if (partIds.has(figure.id)) {
          await store('figure', figureTable, figure, { deletedAt: updatedAt });
        }
      }
      return changed;
    },
  );
};

// Takes a combined figure apart again: puts the text and the separate figures
// back and deletes the combined one, unless something was edited since.
export const restoreCombinedFigures = async ({
  database,
  combinedId,
  changed,
}: {
  database: Dexie;
  combinedId: string;
  changed: ChangedRecord[];
}): Promise<void> => {
  const tables = tablesOf(database);
  const [figureTable] = tables;

  await database.transaction('rw', tables, async () => {
    for (const { objectName, after } of changed) {
      const stored = await database
        .table<DataSourceRecord, string>(objectName)
        .get(after.id);
      if (stored?.updatedAt !== after.updatedAt) {
        throw new PaperChangedError(
          'The paper was edited since, so the figures stay combined.',
        );
      }
    }
    const updatedAt = new Date().toISOString();
    for (const { objectName, before } of changed) {
      await database.table(objectName).put({ ...before, updatedAt });
    }
    const combined = await figureTable.get(combinedId);
    if (combined !== undefined) {
      await figureTable.put({ ...combined, deletedAt: updatedAt, updatedAt });
    }
  });
};
