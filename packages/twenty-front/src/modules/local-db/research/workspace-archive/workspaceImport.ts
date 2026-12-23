import type { Dexie, Table } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { splitRecord } from '@/local-db/research/history/researchHistoryObjects';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';

import {
  type IncomingWorkspace,
  loadIncomingRecord,
} from './incomingWorkspace';
import { WorkspaceArchiveError } from './workspaceArchiveFormat';
import { type WorkspaceBackupStore } from './workspaceBackupStore';
import {
  advanceRecordVersions,
  describeLocalRecord,
  readLocalWorkspace,
} from './workspaceDatabase';
import {
  copyIncomingPaper,
  copyIncomingRecord,
  type MergeAction,
  type RecordWrite,
  resolveMergeActions,
} from './workspaceMergeActions';
import {
  addIncomingHistory,
  readSavePointGraph,
  readSharedRecords,
  savePaperAfterImport,
  savePapersBeforeImport,
} from './workspaceMergeHistory';
import {
  type LocalRecordState,
  type LocalWorkspaceState,
  type MergeChoice,
  planWorkspaceMerge,
  type WorkspaceMergePlan,
} from './workspaceMergePlan';

export type WorkspaceImportStores = {
  database: Dexie;
  history: PersistentResearchHistoryStore;
  backup: WorkspaceBackupStore;
};

export type WorkspaceImportReview = {
  incoming: IncomingWorkspace;
  local: LocalWorkspaceState;
  plan: WorkspaceMergePlan;
};

// What an import would do. Reads both sides and writes nothing.
export const reviewWorkspaceImport = async (
  { database, history, backup }: WorkspaceImportStores,
  incoming: IncomingWorkspace,
): Promise<WorkspaceImportReview> => {
  const local = await readLocalWorkspace(
    database,
    await backup.getRecordVersions(),
  );
  return {
    incoming,
    local,
    plan: planWorkspaceMerge({
      local,
      incoming,
      sharedRecordsOf: await readSharedRecords(history, incoming.history),
    }),
  };
};

export type WorkspaceImportResult = {
  added: number;
  updated: number;
  deleted: number;
  copied: number;
  // Papers whose records were brought in but whose history could not be.
  historyError?: unknown;
  // Paper id to open next, when the import was about one paper.
  manuscriptId?: string;
};

const CHANGED_MEANWHILE =
  'The workspace was changed while you were reviewing, so nothing was imported. Choose the file again to see the current differences.';

const runTransaction = (
  database: Dexie,
  objectNames: string[],
  scope: () => Promise<void>,
): Promise<void> =>
  (
    database.transaction as unknown as (
      mode: 'rw',
      tables: Table<DataSourceRecord, string>[],
      scope: () => Promise<void>,
    ) => Promise<void>
  ).call(
    database,
    'rw',
    objectNames.map((objectName) => database.table(objectName)),
    scope,
  );

const loadWrites = async (
  { incoming, local }: WorkspaceImportReview,
  actions: MergeAction[],
  now: string,
  createId: () => string,
) => {
  const writes: RecordWrite[] = [];
  const removals: { objectName: string; recordId: string }[] = [];
  const copiedPaperIds = new Map<string, string>();
  const takenKeys = new Set<string>();
  for (const { entry, kind } of actions) {
    const { objectName, recordId } = entry;
    if (kind === 'WRITE') {
      const theirs = incoming.records.get(objectName)?.get(recordId);
      if (theirs === undefined) continue;
      writes.push({
        objectName,
        record: await loadIncomingRecord(incoming, theirs),
      });
    } else if (kind === 'DELETE') {
      removals.push({ objectName, recordId });
    } else if (kind === 'COPY') {
      writes.push(
        await copyIncomingRecord({
          incoming,
          objectName,
          recordId,
          now,
          createId,
          takenKeys,
        }),
      );
    } else if (kind === 'COPY_PAPER') {
      const copy = await copyIncomingPaper({
        incoming,
        manuscriptId: recordId,
        now,
        createId,
      });
      copiedPaperIds.set(recordId, copy.manuscriptId);
      writes.push(...copy.writes);
    }
  }
  // Nobody edited these since the review, or the import stops.
  const expected = new Map<
    string,
    { objectName: string; recordId: string; state?: LocalRecordState }
  >();
  for (const { objectName, recordId } of [
    ...writes.map((write) => ({
      objectName: write.objectName,
      recordId: write.record.id,
    })),
    ...removals,
  ]) {
    expected.set(`${objectName}:${recordId}`, {
      objectName,
      recordId,
      state: local.records.get(objectName)?.get(recordId),
    });
  }
  return { writes, removals, copiedPaperIds, expected };
};

const affectedPapers = (
  actions: MergeAction[],
  { local, incoming }: WorkspaceImportReview,
): Set<string> => {
  const manuscriptIds = new Set<string>();
  for (const { entry, kind } of actions) {
    if (kind === 'NONE' || kind === 'COPY_PAPER') continue;
    // A part that moved concerns the paper it left as well.
    const owners = [
      entry.manuscriptId,
      local.records.get(entry.objectName)?.get(entry.recordId)?.manuscriptId,
      incoming.records.get(entry.objectName)?.get(entry.recordId)?.storedForm
        .manuscriptId,
    ];
    for (const owner of owners) {
      if (typeof owner === 'string') manuscriptIds.add(owner);
    }
  }
  return manuscriptIds;
};

export const applyWorkspaceImport = async ({
  stores,
  review,
  choices,
  sourceName,
  now = () => new Date(),
  createId = () => crypto.randomUUID(),
}: {
  stores: WorkspaceImportStores;
  review: WorkspaceImportReview;
  choices: ReadonlyMap<string, MergeChoice>;
  sourceName: string;
  now?: () => Date;
  createId?: () => string;
}): Promise<WorkspaceImportResult> => {
  const { database, history, backup } = stores;
  const { incoming, local, plan } = review;
  const actions = resolveMergeActions(plan, choices);
  const importedAt = now().toISOString();
  const { writes, removals, copiedPaperIds, expected } = await loadWrites(
    review,
    actions,
    importedAt,
    createId,
  );
  const manuscriptIds = affectedPapers(actions, review);

  // Save points first: whatever happens next, today's papers can come back.
  await savePapersBeforeImport({
    database,
    history,
    manuscriptIds,
    message: `Before importing ${sourceName}`,
    now,
  });
  await addIncomingHistory(history, incoming.history);

  const touchedObjects = [
    ...new Set([...expected.values()].map(({ objectName }) => objectName)),
  ];
  if (touchedObjects.length > 0) {
    // One transaction over every table: either all of it lands or none of it.
    await runTransaction(database, touchedObjects, async () => {
      for (const { objectName, recordId, state } of expected.values()) {
        const current: DataSourceRecord | undefined = await database
          .table(objectName)
          .get(recordId);
        const isUnchanged =
          (current === undefined) === (state === undefined) &&
          (current === undefined ||
            state === undefined ||
            (current.updatedAt === state.updatedAt &&
              (typeof current.deletedAt === 'string') === state.isDeleted));
        if (!isUnchanged) throw new WorkspaceArchiveError(CHANGED_MEANWHILE);
      }
      for (const { objectName, record } of writes) {
        await database.table(objectName).put(record);
      }
      for (const { objectName, recordId } of removals) {
        await database.table(objectName).update(recordId, {
          deletedAt: importedAt,
          updatedAt: importedAt,
        });
      }
    });
  }

  const count = (kind: MergeAction['kind']) =>
    actions.filter((action) => action.kind === kind);
  const result: WorkspaceImportResult = {
    added: count('WRITE').filter(({ entry }) => entry.mine === 'ABSENT').length,
    updated: count('WRITE').filter(
      ({ entry }) => entry.mine !== 'ABSENT' && entry.theirs !== 'DELETED',
    ).length,
    deleted:
      removals.length +
      count('WRITE').filter(
        ({ entry }) => entry.mine === 'LIVE' && entry.theirs === 'DELETED',
      ).length,
    copied: count('COPY').length + count('COPY_PAPER').length,
  };
  if (incoming.scope === 'PAPER') {
    const [incomingId] = incoming.records.get('manuscript')?.keys() ?? [];
    result.manuscriptId = copiedPaperIds.get(incomingId) ?? incomingId;
  }

  // The records are in. A history that cannot be completed, on a full disk for
  // example, is reported and does not undo them.
  try {
    const graph = await readSavePointGraph(history, incoming.history);
    for (const manuscriptId of new Set([
      ...Object.keys(incoming.history.heads),
      ...manuscriptIds,
      ...copiedPaperIds.values(),
    ])) {
      await savePaperAfterImport({
        database,
        history,
        incoming,
        graph,
        manuscriptId,
        message: `After importing ${sourceName}`,
        now,
      });
    }
    await rememberVersions({ backup, incoming, local, writes, removals });
  } catch (error) {
    result.historyError = error;
  }
  return result;
};

const rememberVersions = async ({
  backup,
  incoming,
  local,
  writes,
  removals,
}: {
  backup: WorkspaceBackupStore;
  incoming: IncomingWorkspace;
  local: LocalWorkspaceState;
  writes: RecordWrite[];
  removals: { objectName: string; recordId: string }[];
}): Promise<void> => {
  const records = new Map(
    [...local.records].map(([objectName, recordsById]) => [
      objectName,
      new Map(recordsById),
    ]),
  );
  for (const { objectName, record } of writes) {
    const recordsById = records.get(objectName) ?? new Map();
    records.set(objectName, recordsById);
    recordsById.set(record.id, await describeLocalRecord(record));
  }
  for (const { objectName, recordId } of removals) {
    const recordsById = records.get(objectName);
    const state = recordsById?.get(recordId);
    if (state !== undefined) {
      recordsById?.set(recordId, { ...state, isDeleted: true });
    }
  }
  await backup.setRecordVersions(
    advanceRecordVersions(
      { records, recordVersions: local.recordVersions },
      incoming.recordVersions,
    ),
  );
};

export type RecordDifference = {
  fieldName: string;
  mine: string;
  theirs: string;
};

const describeValue = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return 'Empty';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && '$asset' in value) {
    return `Image ${String((value as { $asset: string }).$asset).slice(0, 8)}`;
  }
  return JSON.stringify(value);
};

const FIELDS_NOT_SHOWN = ['id', 'createdAt', 'createdBy'];

// Which fields differ in a record that both sides changed.
export const describeDifferences = async (
  database: Dexie,
  { incoming }: WorkspaceImportReview,
  objectName: string,
  recordId: string,
): Promise<RecordDifference[]> => {
  const record: DataSourceRecord | undefined = await database
    .table(objectName)
    .get(recordId);
  const theirs = incoming.records.get(objectName)?.get(recordId)?.storedForm;
  if (record === undefined || theirs === undefined) return [];
  const [recordObject] = (await splitRecord(record)).objects;
  if (recordObject.kind !== 'RECORD') return [];
  const mine = JSON.parse(recordObject.json) as Record<string, unknown>;
  return [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
    .filter((fieldName) => !FIELDS_NOT_SHOWN.includes(fieldName))
    .map((fieldName) => ({
      fieldName,
      mine: describeValue(mine[fieldName]),
      theirs: describeValue(theirs[fieldName]),
    }))
    .filter(({ mine: ours, theirs: other }) => ours !== other);
};
