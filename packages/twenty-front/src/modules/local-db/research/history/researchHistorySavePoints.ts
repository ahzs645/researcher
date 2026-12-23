import { type DataSourceRecord } from 'twenty-shared/data-source';

import { ResearchHistoryError } from './researchHistoryErrors';
import { canonicalJson, hashText } from './researchHistoryHash';
import { joinRecord, splitRecord } from './researchHistoryObjects';
import {
  DATASET_OBJECT_NAME,
  isPaperObjectName,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  type PaperRecords,
} from './researchHistoryPaperRecords';
import { type PersistentResearchHistoryStore } from './researchHistoryStore';
import {
  RESEARCH_HISTORY_FORMAT,
  RESEARCH_HISTORY_VERSION,
  type ResearchHistoryStore,
  type SavePoint,
  type SavePointKind,
  type SavePointRecords,
  type StoredObject,
} from './researchHistoryTypes';

const SAVE_POINT_KINDS: SavePointKind[] = [
  'MANUAL',
  'BEFORE_IMPORT',
  'AFTER_IMPORT',
  'BEFORE_RESTORE',
  'AFTER_RESTORE',
  'BEFORE_DATA_CHANGE',
  'EXPORT',
];
const CONTENT_HASH = /^[0-9a-f]{64}$/;
const COMMIT_ATTEMPTS = 5;

export const hashSavePoint = ({ id: _id, ...content }: SavePoint) =>
  hashText(canonicalJson(content));

// Checks a save point on its own: its shape, and that nothing in it was altered.
export const verifySavePoint = async (savePoint: SavePoint): Promise<void> => {
  if (
    savePoint.format !== RESEARCH_HISTORY_FORMAT ||
    savePoint.schemaVersion !== RESEARCH_HISTORY_VERSION
  ) {
    throw new ResearchHistoryError(
      'UNKNOWN_FORMAT',
      'This save point was made by another version of the app and cannot be read here.',
    );
  }
  const hasValidShape =
    typeof savePoint.manuscriptId === 'string' &&
    savePoint.manuscriptId.length > 0 &&
    typeof savePoint.message === 'string' &&
    !Number.isNaN(Date.parse(savePoint.createdAt)) &&
    SAVE_POINT_KINDS.includes(savePoint.kind) &&
    Array.isArray(savePoint.parentIds) &&
    savePoint.parentIds.every((parentId) => CONTENT_HASH.test(parentId)) &&
    typeof savePoint.records === 'object' &&
    savePoint.records !== null &&
    Object.entries(savePoint.records).every(
      ([objectName, hashesById]) =>
        isPaperObjectName(objectName) &&
        Object.values(hashesById).every((hash) => CONTENT_HASH.test(hash)),
    ) &&
    savePoint.records.manuscript?.[savePoint.manuscriptId] !== undefined;
  if (!hasValidShape || (await hashSavePoint(savePoint)) !== savePoint.id) {
    throw new ResearchHistoryError(
      'DAMAGED',
      'This save point does not match its fingerprint, so it was not used.',
    );
  }
};

export type SavePointContent = {
  records: SavePointRecords;
  objects: StoredObject[];
};

export const buildSavePointContent = async (
  paperRecords: PaperRecords,
): Promise<SavePointContent> => {
  const records: SavePointRecords = {};
  const objectsByHash = new Map<string, StoredObject>();
  for (const [objectName, objectRecords] of Object.entries(paperRecords)) {
    if (objectRecords.length === 0) continue;
    const hashesById: Record<string, string> = {};
    for (const record of objectRecords) {
      const { hash, objects } = await splitRecord(record);
      hashesById[record.id] = hash;
      for (const storedObject of objects) {
        objectsByHash.set(storedObject.hash, storedObject);
      }
    }
    records[objectName] = hashesById;
  }
  return { records, objects: [...objectsByHash.values()] };
};

export const haveSameRecords = (
  first: SavePointRecords,
  second: SavePointRecords,
): boolean => canonicalJson(first) === canonicalJson(second);

// Whether an existing save point of this same version already does the job. A
// version the author saves by hand gets a save point of its own when the last
// one is automatic, since those can be removed later, or when the note is new.
const alreadyKeeps = (
  head: SavePoint,
  kind: SavePointKind,
  message: string,
): boolean =>
  kind !== 'MANUAL' ||
  (head.kind === 'MANUAL' &&
    (message.length === 0 || message === head.message));

export type CreateSavePointResult = {
  status: 'CREATED' | 'UNCHANGED';
  // The new save point, or the one that already holds this exact version.
  savePoint: SavePoint;
};

export const createSavePoint = async ({
  store,
  manuscriptId,
  paperRecords,
  kind,
  message,
  authorName,
  now = () => new Date(),
}: {
  store: PersistentResearchHistoryStore;
  manuscriptId: string;
  paperRecords: PaperRecords;
  kind: SavePointKind;
  message: string;
  authorName?: string;
  now?: () => Date;
}): Promise<CreateSavePointResult> => {
  const { records, objects } = await buildSavePointContent(paperRecords);

  for (let attempt = 1; ; attempt += 1) {
    const headId = await store.getHead(manuscriptId);
    const head =
      headId === undefined ? undefined : await store.getSavePoint(headId);
    if (
      head !== undefined &&
      haveSameRecords(head.records, records) &&
      alreadyKeeps(head, kind, message)
    ) {
      return { status: 'UNCHANGED', savePoint: head };
    }
    // Later than its parent even when the clock was set back, so the order by
    // time is always the order of the history.
    const createdAt = new Date(
      Math.max(
        now().getTime(),
        head === undefined ? 0 : Date.parse(head.createdAt) + 1,
      ),
    ).toISOString();
    const content: Omit<SavePoint, 'id'> = {
      format: RESEARCH_HISTORY_FORMAT,
      schemaVersion: RESEARCH_HISTORY_VERSION,
      manuscriptId,
      parentIds: headId === undefined ? [] : [headId],
      kind,
      message,
      createdAt,
      ...(authorName === undefined ? {} : { authorName }),
      records,
    };
    const savePoint: SavePoint = {
      ...content,
      id: await hashText(canonicalJson(content)),
    };
    try {
      await store.commitSavePoint(savePoint, objects);
      return { status: 'CREATED', savePoint };
    } catch (error) {
      const headMoved =
        error instanceof ResearchHistoryError && error.code === 'HEAD_MOVED';
      if (!headMoved || attempt >= COMMIT_ATTEMPTS) throw error;
    }
  }
};

// A stored record may only speak for the paper its save point is about.
export const belongsToPaper = (
  objectName: string,
  record: DataSourceRecord,
  manuscriptId: string,
): boolean =>
  objectName === 'manuscript'
    ? record.id === manuscriptId
    : objectName === JOURNAL_TEMPLATE_OBJECT_NAME ||
      objectName === DATASET_OBJECT_NAME ||
      record.manuscriptId === manuscriptId;

// The paper as it was, checked from the save point down to each image.
export const loadSavePointRecords = async (
  store: Pick<ResearchHistoryStore, 'getObject'>,
  savePoint: SavePoint,
): Promise<PaperRecords> => {
  await verifySavePoint(savePoint);
  const paperRecords: PaperRecords = {};
  for (const [objectName, hashesById] of Object.entries(savePoint.records)) {
    paperRecords[objectName] = [];
    for (const [recordId, hash] of Object.entries(hashesById)) {
      const record = await joinRecord(hash, store.getObject);
      if (
        record.id !== recordId ||
        !belongsToPaper(objectName, record, savePoint.manuscriptId)
      ) {
        throw new ResearchHistoryError(
          'DAMAGED',
          'This save point names a record that belongs elsewhere, so it was not used.',
        );
      }
      paperRecords[objectName].push(record);
    }
  }
  return paperRecords;
};
