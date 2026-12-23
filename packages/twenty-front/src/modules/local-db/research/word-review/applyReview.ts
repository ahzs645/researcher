import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { ResearchHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import {
  DATASET_OBJECT_NAME,
  MANUSCRIPT_OBJECT_NAME,
  PAPER_PART_OBJECT_NAMES,
  type PaperRecords,
  paperTables,
  readPaperRecords,
  readPaperRecordsInTransaction,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { haveSamePaperContent } from '@/local-db/research/history/researchHistoryRestore';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import { type BuildBundleInput } from '@/local-db/research/manuscript/manuscriptAssembly';
import { countPrintedWords } from '@/local-db/research/paper-text/countPrintedWords';
import {
  createPaperTextContext,
  type PaperTextManuscript,
} from '@/local-db/research/paper-text/resolvePaperText';

import { COMMENT_OBJECT_NAME } from './comments/commentFields';
import { addReviewComments, followTextChange } from './comments/commentStore';
import { planReview, type ReviewPlan } from './reviewMerge';
import {
  changeDecisions,
  readReview,
  reviewTable,
  WORD_REVIEW_OBJECT_NAME,
} from './reviewStore';
import { diffIntoHunks, movePosition } from './textHunks';
import {
  parseSourceFieldKey,
  type ReceivedFile,
  type ReviewDecisions,
} from './wordReviewTypes';
import { WordReviewError } from './wordReviewErrors';

const OBJECT_NAMES = [MANUSCRIPT_OBJECT_NAME, ...PAPER_PART_OBJECT_NAMES];

// The texts of the paper now, by the keys the review uses.
export const currentTexts = (
  records: PaperRecords,
  keys: string[],
): Record<string, string | undefined> =>
  Object.fromEntries(
    keys.map((key) => {
      const { objectName, recordId, field } = parseSourceFieldKey(key);
      const record = records[objectName]?.find(({ id }) => id === recordId);
      if (record === undefined) return [key, undefined];
      const value = record[field];
      return [key, typeof value === 'string' ? value : ''];
    }),
  );

export type ApplyReviewResult =
  | { status: 'NOTHING_ACCEPTED' }
  // Every accepted change has to be looked at again first.
  | { status: 'WAITING'; waiting: string[] }
  | {
      status: 'APPLIED';
      changeCount: number;
      commentCount: number;
      waiting: string[];
      before: SavePoint;
      after?: SavePoint;
      changedRecordIds: Record<string, string[]>;
    };

const acceptedComments = (
  { items }: ReceivedFile,
  decisions: ReviewDecisions,
) =>
  items.filter(
    ({ id, kind }) => kind === 'COMMENT' && decisions[id]?.state === 'ACCEPTED',
  );

const planOf = (
  file: ReceivedFile,
  decisions: ReviewDecisions,
  records: PaperRecords,
): { plan: ReviewPlan; texts: Record<string, string | undefined> } => {
  const texts = currentTexts(records, Object.keys(file.sources));
  return { plan: planReview(file, decisions, texts), texts };
};

// Everything accepted goes into the paper in one step, between two save
// points, or nothing does.
export const applyReview = async ({
  database,
  store,
  manuscriptId,
  reviewId,
  now = () => new Date(),
}: {
  database: Dexie;
  store: PersistentResearchHistoryStore;
  manuscriptId: string;
  reviewId: string;
  now?: () => Date;
}): Promise<ApplyReviewResult> => {
  const review = await readReview(database, reviewId);
  if (review === undefined) {
    throw new WordReviewError('This review is no longer in the workspace.');
  }
  const { file, decisions } = review;
  const current = await readPaperRecords(database, manuscriptId);
  const { plan } = planOf(file, decisions, current);
  const comments = acceptedComments(file, decisions);
  if (plan.applied.length === 0 && comments.length === 0) {
    return plan.waiting.length === 0
      ? { status: 'NOTHING_ACCEPTED' }
      : { status: 'WAITING', waiting: plan.waiting };
  }
  const { savePoint: before } = await createSavePoint({
    store,
    manuscriptId,
    paperRecords: current,
    kind: 'BEFORE_IMPORT',
    message: `Before the changes from “${file.fileName}”`,
    now,
  });

  const changedRecordIds: Record<string, string[]> = {};
  const note = (objectName: string, ids: string[]) => {
    changedRecordIds[objectName] = [
      ...new Set([...(changedRecordIds[objectName] ?? []), ...ids]),
    ];
  };
  const written = await database.transaction(
    'rw',
    [...paperTables(database), reviewTable(database)],
    async () => {
      const latest = await readPaperRecordsInTransaction(
        database,
        manuscriptId,
      );
      const latestReview = await readReview(database, reviewId);
      if (
        !haveSamePaperContent(latest, current, OBJECT_NAMES) ||
        JSON.stringify(latestReview?.decisions) !== JSON.stringify(decisions)
      ) {
        throw new ResearchHistoryError(
          'PAPER_CHANGED',
          'The paper was edited at the same moment, so nothing was changed. Try again.',
        );
      }
      const changedAt = now();
      const printing = createPaperTextContext({
        manuscript: latest[MANUSCRIPT_OBJECT_NAME][0] as PaperTextManuscript,
        figures: (latest.figure ??
          []) as unknown as BuildBundleInput['figures'],
        datasets: latest[
          DATASET_OBJECT_NAME
        ] as unknown as BuildBundleInput['datasets'],
      });
      for (const [key, text] of Object.entries(plan.texts)) {
        const field = parseSourceFieldKey(key);
        const table = database.table<DataSourceRecord, string>(
          field.objectName,
        );
        const isSectionText =
          field.objectName === 'manuscriptSection' && field.field === 'content';
        await table.update(field.recordId, {
          [field.field]: text,
          ...(isSectionText
            ? { wordCount: countPrintedWords(text, printing) }
            : {}),
          updatedAt: changedAt.toISOString(),
        });
        note(field.objectName, [field.recordId]);
        note(
          COMMENT_OBJECT_NAME,
          await followTextChange(database, {
            manuscriptId,
            field,
            before: currentTexts(current, [key])[key] ?? '',
            after: text,
          }),
        );
      }
      const after = await readPaperRecordsInTransaction(database, manuscriptId);
      note(
        COMMENT_OBJECT_NAME,
        await addReviewComments(database, {
          manuscriptId,
          items: comments,
          now: changedAt.toISOString(),
          locate: ({ key, start, end }) => {
            const text = currentTexts(after, [key])[key];
            if (text === undefined) return undefined;
            const hunks = diffIntoHunks(file.sources[key] ?? '', text);
            const from = movePosition(hunks, start, 'START');
            const to = start === end ? from : movePosition(hunks, end, 'END');
            return {
              text,
              passage: { start: from, end: Math.max(from, to) },
            };
          },
        }),
      );
      const decided = [...plan.applied, ...comments.map(({ id }) => id)];
      await changeDecisions(
        database,
        reviewId,
        Object.fromEntries(
          decided.map((id) => [
            id,
            { ...decisions[id], state: 'APPLIED' as const },
          ]),
        ),
        changedAt,
      );
      note(WORD_REVIEW_OBJECT_NAME, [reviewId]);
      return readPaperRecordsInTransaction(database, manuscriptId);
    },
  );

  const outcome = {
    status: 'APPLIED' as const,
    changeCount: plan.applied.length,
    commentCount: comments.length,
    waiting: plan.waiting,
    before,
    changedRecordIds,
  };
  try {
    const { savePoint: after } = await createSavePoint({
      store,
      manuscriptId,
      paperRecords: written,
      kind: 'AFTER_IMPORT',
      message: `Accepted changes from “${file.fileName}”`,
      now,
    });
    return { ...outcome, after };
  } catch {
    // The paper is right either way; History makes the next one.
    return outcome;
  }
};
