import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  moveFitValues,
  renameFitFigures,
} from '@/local-db/research/linked-data/moveFigureLinks';
import { countWords } from '@/local-db/research/manuscript/manuscriptAssembly';
import { rewriteFigureKeysInRecord } from '@/local-db/research/manuscript/manuscriptFigureKeyRewrite';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';

const isLive = ({ deletedAt }: DataSourceRecord): boolean =>
  deletedAt === null || deletedAt === undefined;

const keyOf = ({ id, refKey }: DataSourceRecord): string =>
  typeof refKey === 'string' && refKey.trim().length > 0 ? refKey.trim() : id;

export class FigureKeyTakenError extends Error {
  constructor(key: string) {
    super(`#${key} is already the key of another figure in this paper.`);
    this.name = 'FigureKeyTakenError';
  }
}

// Gives a figure a new key and rewrites everything in the paper that cites it,
// in one transaction over what is stored now: all of it changes or none does.
// Returns the changed records by object name.
export const renameFigureKey = async ({
  database,
  figureId,
  nextKey,
}: {
  database: Dexie;
  figureId: string;
  nextKey: string;
}): Promise<Record<string, string[]>> => {
  const figureTable = database.table<DataSourceRecord, string>('figure');
  const manuscriptTable = database.table<DataSourceRecord, string>(
    'manuscript',
  );
  const sectionTable = database.table<DataSourceRecord, string>(
    'manuscriptSection',
  );
  const replyTable = database.table<DataSourceRecord, string>(
    REVIEWER_COMMENT_OBJECT_NAME,
  );

  return database.transaction(
    'rw',
    [figureTable, manuscriptTable, sectionTable, replyTable],
    async () => {
      const figure = await figureTable.get(figureId);
      if (figure === undefined) throw new Error('That figure is gone');
      const { manuscriptId } = figure;
      if (typeof manuscriptId !== 'string') {
        throw new Error('That figure is not part of a paper');
      }
      const inPaper = (table: typeof figureTable) =>
        table.where('manuscriptId').equals(manuscriptId).toArray();

      const figures = await inPaper(figureTable);
      const otherKeys = figures
        .filter((other) => other.id !== figureId && isLive(other))
        .map(keyOf);
      if (
        otherKeys.some((key) => key.toLowerCase() === nextKey.toLowerCase())
      ) {
        throw new FigureKeyTakenError(nextKey);
      }

      const replacements = new Map([[keyOf(figure), nextKey]]);
      const updatedAt = new Date().toISOString();
      const changed: Record<string, string[]> = {};
      // Deleted parts are rewritten too, so one that is brought back still
      // points at the right figure.
      const rewrite = async (
        objectName: string,
        table: typeof figureTable,
        records: DataSourceRecord[],
      ) => {
        for (const record of records) {
          const text = rewriteFigureKeysInRecord(
            objectName,
            record,
            replacements,
            otherKeys,
          );
          const isRenamed = record.id === figureId;
          const namedValues = moveFitValues(
            record.namedValues,
            renameFitFigures(replacements),
          );
          if (text === null && namedValues === null && !isRenamed) continue;
          await table.put({
            ...record,
            ...text,
            ...(namedValues === null ? {} : { namedValues }),
            ...(isRenamed ? { refKey: nextKey } : {}),
            ...(text?.content !== undefined
              ? { wordCount: countWords(text.content) }
              : {}),
            updatedAt,
          });
          (changed[objectName] ??= []).push(record.id);
        }
      };

      await rewrite('figure', figureTable, figures);
      await rewrite(
        'manuscriptSection',
        sectionTable,
        await inPaper(sectionTable),
      );
      await rewrite(
        REVIEWER_COMMENT_OBJECT_NAME,
        replyTable,
        await inPaper(replyTable),
      );
      const manuscript = await manuscriptTable.get(manuscriptId);
      if (manuscript !== undefined) {
        await rewrite('manuscript', manuscriptTable, [manuscript]);
      }
      return changed;
    },
  );
};
