import { type Dexie } from 'dexie';

import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import {
  DATASET_OBJECT_NAME,
  MANUSCRIPT_OBJECT_NAME,
  type PaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { loadSavePointRecords } from '@/local-db/research/history/researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import {
  buildManuscriptBundle,
  type BuildBundleInput,
  type ManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { prepareManuscriptBundleWithCsl } from '@/local-db/research/manuscript/manuscriptCslIntegration';

import { guessSentCopy } from './guessedCopy';
import { buildReviewItems } from './reviewItems';
import {
  addReview,
  findReviewOfFile,
  findSentCopy,
  type StoredReview,
} from './reviewStore';
import { MARK_PREFIX } from './sentCopy';
import {
  loadWordReview,
  SAVE_POINT_PROPERTY,
  SENT_COPY_PROPERTY,
} from './wordReviewExport';
import { WordReviewError } from './wordReviewErrors';
import { type ReceivedFile, type SentCopy } from './wordReviewTypes';

type Reader = Awaited<ReturnType<typeof loadWordReview>>;
type Review = ReturnType<Reader['readWordReview']>;

const FILE_ERRORS: Record<string, string> = {
  NOT_WORD:
    'This is not a Word file (.docx). An older .doc file has to be opened in Word and saved as .docx first.',
  TOO_LARGE: 'This file is too large to be a paper, so it was not opened.',
  DAMAGED: 'This file is damaged and could not be read.',
  PROTECTED:
    'This file is protected with a password. Save it in Word without one, then try again.',
};

const readFile = async (bytes: Uint8Array): Promise<Review> => {
  const { readWordReview, WordFileError } = await loadWordReview();
  try {
    return readWordReview(bytes);
  } catch (error) {
    if (error instanceof WordFileError) {
      throw new WordReviewError(
        `${FILE_ERRORS[error.code] ?? FILE_ERRORS.DAMAGED} Nothing was changed.`,
      );
    }
    throw error;
  }
};

const MARK = new RegExp(`^${MARK_PREFIX}([0-9a-f]+)_`);

// From the file's properties, or from the marks in the text: some programs
// keep only one of the two.
const sentCopyIdOf = (review: Review): string | undefined => {
  const property = review.properties[SENT_COPY_PROPERTY];
  if (property !== undefined) return property;
  for (const { marks } of review.paragraphs) {
    for (const { name } of marks) {
      const id = MARK.exec(name)?.[1];
      if (id !== undefined) return id;
    }
  }
  return undefined;
};

// The version of the save point, with the numbers, the data and the switched-off
// groups it had then.
const inputFromRecords = (
  {
    paperText: _paperText,
    storedInput: _storedInput,
    ...current
  }: BuildBundleInput,
  records: PaperRecords,
): BuildBundleInput => ({
  ...current,
  manuscript: {
    ...current.manuscript,
    ...(records[MANUSCRIPT_OBJECT_NAME]?.[0] as
      | Pick<
          BuildBundleInput['manuscript'],
          'name' | 'namedValues' | 'optionalGroups'
        >
      | undefined),
    titlePageExtraLines: current.manuscript.titlePageExtraLines,
  },
  datasets: (records[DATASET_OBJECT_NAME] ??
    []) as unknown as BuildBundleInput['datasets'],
  sections: (records.manuscriptSection ??
    []) as unknown as BuildBundleInput['sections'],
  figures: (records.figure ?? []) as unknown as BuildBundleInput['figures'],
  references: (records.reference ??
    []) as unknown as BuildBundleInput['references'],
});

const guessBase = async ({
  review,
  bundle,
  history,
  now,
}: {
  review: Review;
  bundle: ManuscriptBundle;
  history: PersistentResearchHistoryStore;
  now: string;
}): Promise<{ sentCopy: SentCopy; basis: ReceivedFile['basis'] }> => {
  const savePointId = review.properties[SAVE_POINT_PROPERTY];
  const savePoint =
    savePointId === undefined
      ? undefined
      : await history.getSavePoint(savePointId);
  const isOfThisPaper =
    savePoint?.manuscriptId === bundle.sourceInput.manuscript.id;
  const input =
    savePoint !== undefined && isOfThisPaper
      ? inputFromRecords(
          bundle.sourceInput,
          await loadSavePointRecords(history, savePoint),
        )
      : bundle.sourceInput;
  return {
    basis: isOfThisPaper ? 'SAVE_POINT' : 'CURRENT_PAPER',
    sentCopy: guessSentCopy(
      await prepareManuscriptBundleWithCsl(buildManuscriptBundle(input), {
        citationAnchors: true,
      }),
      { id: 'guessed', createdAt: now },
    ),
  };
};

const TOO_DIFFERENT = 0.6;

// How much of what was sent is nowhere in the file.
const shareMissing = (
  { paragraphs }: SentCopy,
  items: ReceivedFile['items'],
): number => {
  const total = paragraphs.reduce(
    (sum, { text, source }) => sum + (source === undefined ? 0 : text.length),
    0,
  );
  const missing = items.reduce(
    (sum, { kind, isTracked, removed }) =>
      sum + (kind === 'PARAGRAPH_DELETED' && !isTracked ? removed.length : 0),
    0,
  );
  return total === 0 ? 1 : missing / total;
};

export const receiveWordFile = async ({
  bytes,
  fileName,
  bundle,
  database,
  history,
  now = () => new Date(),
}: {
  bytes: Uint8Array;
  fileName: string;
  // The paper as it is now.
  bundle: ManuscriptBundle;
  database: Dexie;
  history: PersistentResearchHistoryStore;
  now?: () => Date;
}): Promise<{ review: StoredReview; isKnown: boolean }> => {
  const manuscriptId = bundle.sourceInput.manuscript.id;
  const fileHash = await hashBytes(bytes);
  const known = await findReviewOfFile(database, manuscriptId, fileHash);
  if (known !== undefined) return { review: known, isKnown: true };

  const review = await readFile(bytes);
  const receivedAt = now().toISOString();
  const sentCopyId = sentCopyIdOf(review);
  const found =
    sentCopyId === undefined
      ? undefined
      : await findSentCopy(database, sentCopyId);
  if (found !== undefined && found.manuscriptId !== manuscriptId) {
    const other = await database.table('manuscript').get(found.manuscriptId);
    const title =
      typeof other?.name === 'string' && other.name.trim().length > 0
        ? `“${other.name.trim()}”`
        : 'another paper';
    throw new WordReviewError(
      `This file was made from ${title}, not from this paper. Open that paper to bring it back. Nothing was changed.`,
    );
  }
  const { sentCopy, basis } =
    found === undefined
      ? await guessBase({ review, bundle, history, now: receivedAt })
      : { sentCopy: found, basis: 'SENT_COPY' as const };
  const items = buildReviewItems(review, sentCopy).filter(
    // Without the sent file there is no telling how a word looked in it.
    ({ kind, isTracked }) =>
      basis === 'SENT_COPY' || kind !== 'FORMATTED' || isTracked,
  );
  if (basis !== 'SENT_COPY' && shareMissing(sentCopy, items) > TOO_DIFFERENT) {
    throw new WordReviewError(
      'This file has little in common with this paper. To add it as a paper of its own, use Import instead. Nothing was changed.',
    );
  }
  const file: ReceivedFile = {
    version: 1,
    fileName,
    receivedAt,
    basis,
    items:
      basis === 'SENT_COPY'
        ? items
        : items.map((item) =>
            !item.isTracked &&
            item.caution === undefined &&
            item.splices.length > 0
              ? { ...item, caution: { kind: 'UNCERTAIN_SIDE' as const } }
              : item,
          ),
    sources: sentCopy.sources,
    ...(sentCopyId === undefined ? {} : { sentCopyId }),
    ...(review.properties[SAVE_POINT_PROPERTY] === undefined
      ? {}
      : { savePointId: review.properties[SAVE_POINT_PROPERTY] }),
    ...(review.application === undefined
      ? {}
      : { application: review.application }),
  };
  return {
    review: await addReview(database, manuscriptId, fileHash, file),
    isKnown: false,
  };
};
