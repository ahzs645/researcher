import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { ResearchHistoryError } from './researchHistoryErrors';
import { canonicalJson } from './researchHistoryHash';
import { FIELDS_OUTSIDE_HISTORY } from './researchHistoryObjects';
import {
  DATASET_OBJECT_NAME,
  isLiveRecord,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  MANUSCRIPT_OBJECT_NAME,
  PAPER_PART_OBJECT_NAMES,
  type PaperRecords,
  readPaperRecords,
  readPaperRecordsInTransaction,
  runPaperTransaction,
} from './researchHistoryPaperRecords';
import { placeRestoredRecord } from './researchHistoryPlacement';
import {
  belongsToPaper,
  createSavePoint,
  loadSavePointRecords,
} from './researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from './researchHistoryStore';
import { type SavePoint } from './researchHistoryTypes';

export type RestoreScope =
  | { kind: 'PAPER' }
  // One section, figure or reference, or the paper's own details.
  | { kind: 'RECORD'; objectName: string; recordId: string };

export type RestoreResult =
  | { status: 'UNCHANGED'; differingDatasets: string[] }
  | {
      status: 'RESTORED';
      // Holds the paper as it was just before.
      before: SavePoint;
      // Undefined when the paper was restored but its new state could not be
      // added to the history, for the reason in `afterError`.
      after?: SavePoint;
      afterError?: unknown;
      // The ids written or removed, by object name.
      changedRecordIds: Record<string, string[]>;
      // The journal template was edited since. It serves other papers too, so
      // it was left alone.
      journalTemplateDiffers: boolean;
      // Names of the datasets that hold other data now. They were left alone
      // for the same reason, and can be restored one by one.
      differingDatasets: string[];
    };

const contentOf = (record: DataSourceRecord): string =>
  canonicalJson(
    Object.fromEntries(
      Object.entries(record).filter(
        ([key]) => !(FIELDS_OUTSIDE_HISTORY as readonly string[]).includes(key),
      ),
    ),
  );

export const haveSamePaperContent = (
  first: PaperRecords,
  second: PaperRecords,
  objectNames: string[],
): boolean => {
  const describe = (paperRecords: PaperRecords) =>
    canonicalJson(
      objectNames.map((objectName) =>
        (paperRecords[objectName] ?? [])
          .map((record) => [record.id, contentOf(record)])
          .sort(([firstId], [secondId]) => (firstId < secondId ? -1 : 1)),
      ),
    );
  return describe(first) === describe(second);
};

type RestorePlan = {
  write: Array<{ objectName: string; record: DataSourceRecord }>;
  remove: Array<{ objectName: string; id: string }>;
};

export const planRestore = (
  current: PaperRecords,
  saved: PaperRecords,
  scope: RestoreScope,
): RestorePlan => {
  const plan: RestorePlan = { write: [], remove: [] };
  for (const objectName of [
    MANUSCRIPT_OBJECT_NAME,
    ...PAPER_PART_OBJECT_NAMES,
    // Only when it is what someone asked for.
    ...(scope.kind === 'RECORD' ? [DATASET_OBJECT_NAME] : []),
  ]) {
    const isInScope = (recordId: string) =>
      scope.kind === 'PAPER' ||
      (scope.objectName === objectName && scope.recordId === recordId);
    const currentById = new Map(
      (current[objectName] ?? []).map((record) => [record.id, record]),
    );
    const savedRecords = saved[objectName] ?? [];
    const recordsInScope = savedRecords
      .filter(({ id }) => isInScope(id))
      .flatMap((record) =>
        scope.kind === 'RECORD' && typeof record.orderIndex === 'number'
          ? placeRestoredRecord(record, current[objectName] ?? [], savedRecords)
          : [record],
      );
    for (const record of recordsInScope) {
      const existing = currentById.get(record.id);
      if (existing === undefined || contentOf(existing) !== contentOf(record)) {
        plan.write.push({ objectName, record });
      }
    }
    if (scope.kind === 'PAPER') {
      const savedIds = new Set(savedRecords.map(({ id }) => id));
      for (const id of currentById.keys()) {
        if (!savedIds.has(id)) plan.remove.push({ objectName, id });
      }
    }
  }
  return plan;
};

const listChangedRecordIds = (plan: RestorePlan): Record<string, string[]> => {
  const changedRecordIds: Record<string, string[]> = {};
  for (const { objectName, id } of [
    ...plan.write.map(({ objectName, record }) => ({
      objectName,
      id: record.id,
    })),
    ...plan.remove,
  ]) {
    (changedRecordIds[objectName] ??= []).push(id);
  }
  return changedRecordIds;
};

// Call inside a transaction.
const applyRestorePlan = async (
  database: Dexie,
  manuscriptId: string,
  plan: RestorePlan,
  now: string,
) => {
  for (const { objectName, record } of plan.write) {
    const table = database.table<DataSourceRecord, string>(objectName);
    const existing = await table.get(record.id);
    if (
      isLiveRecord(existing) &&
      !belongsToPaper(objectName, existing, manuscriptId)
    ) {
      throw new ResearchHistoryError(
        'PAPER_CHANGED',
        `“${String(existing.name ?? 'A part')}” now belongs to another paper, so nothing was restored.`,
      );
    }
    const kept = Object.fromEntries(
      FIELDS_OUTSIDE_HISTORY.filter(
        (field) => existing?.[field] !== undefined,
      ).map((field) => [field, existing?.[field]]),
    );
    await table.put({
      ...record,
      ...kept,
      updatedAt: now,
      deletedAt: null,
    } as DataSourceRecord);
  }
  for (const { objectName, id } of plan.remove) {
    await database
      .table(objectName)
      .update(id, { deletedAt: now, updatedAt: now });
  }
};

// Brings back the template the paper named when the workspace lost it.
const restoreMissingJournalTemplate = async (
  database: Dexie,
  saved: PaperRecords,
  now: string,
): Promise<boolean> => {
  const savedTemplate = saved[JOURNAL_TEMPLATE_OBJECT_NAME]?.[0];
  if (savedTemplate === undefined) return false;
  const table = database.table<DataSourceRecord, string>(
    JOURNAL_TEMPLATE_OBJECT_NAME,
  );
  const existing = await table.get(savedTemplate.id);
  if (isLiveRecord(existing)) {
    return contentOf(existing) !== contentOf(savedTemplate);
  }
  await table.put({ ...savedTemplate, updatedAt: now, deletedAt: null });
  return false;
};

// The saved datasets the workspace lost, to bring back, and the names of those
// that hold something else now, which stay as they are.
const checkSavedDatasets = async (
  database: Dexie,
  saved: PaperRecords,
): Promise<{ missing: DataSourceRecord[]; differing: string[] }> => {
  const table = database.table<DataSourceRecord, string>(DATASET_OBJECT_NAME);
  const missing: DataSourceRecord[] = [];
  const differing: string[] = [];
  for (const dataset of saved[DATASET_OBJECT_NAME] ?? []) {
    const existing = await table.get(dataset.id);
    if (!isLiveRecord(existing)) missing.push(dataset);
    else if (contentOf(existing) !== contentOf(dataset)) {
      differing.push(String(existing.name ?? 'Untitled dataset'));
    }
  }
  return { missing, differing };
};

export const restoreSavePoint = async ({
  database,
  store,
  savePoint,
  scope,
  beforeMessage,
  afterMessage,
  now = () => new Date(),
}: {
  database: Dexie;
  store: PersistentResearchHistoryStore;
  savePoint: SavePoint;
  scope: RestoreScope;
  beforeMessage: string;
  afterMessage: string;
  now?: () => Date;
}): Promise<RestoreResult> => {
  const { manuscriptId } = savePoint;
  // Read in full first: a damaged save point is refused before anything moves.
  const saved = await loadSavePointRecords(store, savePoint);
  if (
    scope.kind === 'RECORD' &&
    saved[scope.objectName]?.some(({ id }) => id === scope.recordId) !== true
  ) {
    throw new ResearchHistoryError(
      'NOT_FOUND',
      'That part is not in this save point.',
    );
  }
  const current = await readPaperRecords(database, manuscriptId);
  const plan = planRestore(current, saved, scope);
  const { missing, differing: differingDatasets } =
    scope.kind === 'PAPER'
      ? await checkSavedDatasets(database, saved)
      : { missing: [], differing: [] };
  plan.write.push(
    ...missing.map((record) => ({ objectName: DATASET_OBJECT_NAME, record })),
  );
  if (plan.write.length === 0 && plan.remove.length === 0) {
    return { status: 'UNCHANGED', differingDatasets };
  }

  const { savePoint: before } = await createSavePoint({
    store,
    manuscriptId,
    paperRecords: current,
    kind: 'BEFORE_RESTORE',
    message: beforeMessage,
    now,
  });

  const objectNames = [
    MANUSCRIPT_OBJECT_NAME,
    ...PAPER_PART_OBJECT_NAMES,
    ...(scope.kind === 'RECORD' && scope.objectName === DATASET_OBJECT_NAME
      ? [DATASET_OBJECT_NAME]
      : []),
  ];
  const restoresDetails =
    scope.kind === 'PAPER' || scope.objectName === MANUSCRIPT_OBJECT_NAME;
  // One transaction over every table: either all of it lands or none of it.
  const { restored, journalTemplateDiffers } = await runPaperTransaction(
    database,
    'rw',
    async () => {
      const latest = await readPaperRecordsInTransaction(
        database,
        manuscriptId,
      );
      if (!haveSamePaperContent(latest, current, objectNames)) {
        throw new ResearchHistoryError(
          'PAPER_CHANGED',
          'The paper was edited while it was being restored, so nothing was changed. Try again.',
        );
      }
      const restoredAt = now().toISOString();
      await applyRestorePlan(database, manuscriptId, plan, restoredAt);
      const templateDiffers = restoresDetails
        ? await restoreMissingJournalTemplate(database, saved, restoredAt)
        : false;
      const written = await readPaperRecordsInTransaction(
        database,
        manuscriptId,
      );
      if (
        scope.kind === 'PAPER' &&
        !haveSamePaperContent(written, saved, objectNames)
      ) {
        throw new ResearchHistoryError(
          'PAPER_CHANGED',
          'The paper could not be put back exactly as it was, so nothing was changed.',
        );
      }
      return { restored: written, journalTemplateDiffers: templateDiffers };
    },
  );

  const outcome = {
    status: 'RESTORED' as const,
    before,
    changedRecordIds: listChangedRecordIds(plan),
    journalTemplateDiffers,
    differingDatasets,
  };
  try {
    const { savePoint: after } = await createSavePoint({
      store,
      manuscriptId,
      paperRecords: restored,
      kind: 'AFTER_RESTORE',
      message: afterMessage,
      now,
    });
    return { ...outcome, after };
  } catch (afterError) {
    return { ...outcome, afterError };
  }
};
