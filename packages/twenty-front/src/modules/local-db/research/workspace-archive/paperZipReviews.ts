import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import { type PortableZipFiles } from '@/local-db/research/manuscript/manuscriptPortableZip';
import {
  REVIEWER_COMMENT_OBJECT_NAME,
  SUBMISSION_OBJECT_SPECS,
  SUBMISSION_ROUND_OBJECT_NAME,
} from '@/local-db/research/submission/submissionObjectSpecs';

import { WorkspaceArchiveError } from './workspaceArchiveFormat';
import {
  encodeArchiveText,
  formatArchiveJson,
  isPlainObject,
} from './workspaceArchiveRecordFiles';

// A paper's submissions and reviews in its ZIP. Reviews are confidential, so
// they are in a file of their own, which is there only when the author chose
// it. An older app, or a paper sent without it, simply has no such file.

export const PAPER_REVIEWS_FILENAME = 'confidential-reviews.json';
const REVIEWS_FORMAT = 'researcher-reviews';
const REVIEWS_VERSION = 1;

export type PaperReviews = {
  submissionRounds: DataSourceRecord[];
  reviewerComments: DataSourceRecord[];
};

export const addReviewFiles = async (
  database: Dexie,
  manuscriptId: string,
  files: PortableZipFiles,
): Promise<void> => {
  const read = async (objectName: string): Promise<DataSourceRecord[]> =>
    (
      await database
        .table<DataSourceRecord>(objectName)
        .where('manuscriptId')
        .equals(manuscriptId)
        .toArray()
    )
      .filter(isLiveRecord)
      .sort((first, second) => (first.id < second.id ? -1 : 1));
  files[PAPER_REVIEWS_FILENAME] = encodeArchiveText(
    formatArchiveJson({
      format: REVIEWS_FORMAT,
      schemaVersion: REVIEWS_VERSION,
      submissionRounds: await read(SUBMISSION_ROUND_OBJECT_NAME),
      reviewerComments: await read(REVIEWER_COMMENT_OBJECT_NAME),
    }),
  );
};

const KNOWN_FIELDS = new Map(
  SUBMISSION_OBJECT_SPECS.map(({ nameSingular, fields }) => [
    nameSingular,
    fields,
  ]),
);

// Only what the app itself writes: a file can come from anywhere.
const checkedRecord = (
  objectName: string,
  value: unknown,
): DataSourceRecord => {
  if (!isPlainObject(value) || typeof value.id !== 'string') {
    throw new WorkspaceArchiveError(
      'The reviews in this ZIP cannot be read. Nothing was imported.',
    );
  }
  const record: DataSourceRecord = { id: value.id };
  for (const name of ['name', 'createdAt', 'submissionRoundId']) {
    if (typeof value[name] === 'string') record[name] = value[name];
  }
  for (const { name, type } of KNOWN_FIELDS.get(objectName) ?? []) {
    const wanted =
      type === 'NUMBER' ? 'number' : type === 'BOOLEAN' ? 'boolean' : 'string';
    if (typeof value[name] === wanted) record[name] = value[name];
  }
  return record;
};

export const parsePaperReviews = (text: string): PaperReviews => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = null;
  }
  if (
    !isPlainObject(value) ||
    value.format !== REVIEWS_FORMAT ||
    !Array.isArray(value.submissionRounds) ||
    !Array.isArray(value.reviewerComments)
  ) {
    throw new WorkspaceArchiveError(
      'The reviews in this ZIP cannot be read. Nothing was imported.',
    );
  }
  if (value.schemaVersion !== REVIEWS_VERSION) {
    throw new WorkspaceArchiveError(
      'The reviews in this ZIP were written by a newer version of Researcher. Reload this page, then import it again.',
    );
  }
  return {
    submissionRounds: value.submissionRounds.map((record) =>
      checkedRecord(SUBMISSION_ROUND_OBJECT_NAME, record),
    ),
    reviewerComments: value.reviewerComments.map((record) =>
      checkedRecord(REVIEWER_COMMENT_OBJECT_NAME, record),
    ),
  };
};

// As records of the paper they are imported into. A copy gets ids of its own,
// or it would take the reviews away from the paper they came from.
export const incomingReviewRecords = (
  reviews: PaperReviews,
  manuscriptId: string,
  keepsIds: boolean,
  createId: () => string,
): Map<string, DataSourceRecord[]> => {
  const roundIds = new Map(
    reviews.submissionRounds.map(({ id }) => [id, keepsIds ? id : createId()]),
  );
  return new Map([
    [
      SUBMISSION_ROUND_OBJECT_NAME,
      reviews.submissionRounds.map((round) => ({
        ...round,
        id: roundIds.get(round.id) ?? round.id,
        manuscriptId,
      })),
    ],
    [
      REVIEWER_COMMENT_OBJECT_NAME,
      reviews.reviewerComments.map(({ submissionRoundId, ...comment }) => ({
        ...comment,
        id: keepsIds ? comment.id : createId(),
        manuscriptId,
        submissionRoundId: roundIds.get(String(submissionRoundId)) ?? null,
      })),
    ],
  ]);
};
