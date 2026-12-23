import type Dexie from 'dexie';

import { isStorageFullError } from '@/local-db/research/history/researchHistoryErrors';
import {
  isLiveRecord,
  readPaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { createSavePoint } from '@/local-db/research/history/researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';

import {
  type ArchiveFileSink,
  buildWorkspaceArchive,
  type WorkspaceArchiveSource,
} from './workspaceArchiveBuild';
import { type WorkspaceArchiveManifest } from './workspaceArchiveFormat';
import {
  advanceRecordVersions,
  createDatabaseRecordSource,
  readLocalWorkspace,
} from './workspaceDatabase';
import { type WorkspaceImportStores } from './workspaceImport';
import { createWorkspaceZipWriter } from './workspaceZipWriter';

// A save point per paper, if it changed since its last one. It is what a later
// import compares with to tell who changed what.
export const savePapersForExport = async ({
  database,
  history,
  manuscriptIds,
  message,
  now = () => new Date(),
}: {
  database: Dexie;
  history: PersistentResearchHistoryStore;
  manuscriptIds?: string[];
  message: string;
  now?: () => Date;
}): Promise<{ isStorageFull: boolean }> => {
  const ids =
    manuscriptIds ??
    (await database.table('manuscript').toCollection().primaryKeys());
  for (const manuscriptId of ids as string[]) {
    if (!isLiveRecord(await database.table('manuscript').get(manuscriptId))) {
      continue;
    }
    try {
      await createSavePoint({
        store: history,
        manuscriptId,
        paperRecords: await readPaperRecords(database, manuscriptId),
        kind: 'EXPORT',
        message,
        now,
      });
    } catch (error) {
      // A full disk is when a backup matters most, so it goes on without.
      if (isStorageFullError(error)) return { isStorageFull: true };
      throw error;
    }
  }
  return { isStorageFull: false };
};

export type WorkspaceExportResult = {
  manifest: WorkspaceArchiveManifest;
  // Remembered once the archive has safely reached the author.
  recordVersions: WorkspaceArchiveSource['recordVersions'];
  isStorageFull: boolean;
};

export const exportWorkspace = async ({
  stores: { database, history, backup },
  workspaceMode,
  sink,
  now,
}: {
  stores: WorkspaceImportStores;
  workspaceMode?: 'SOLO' | 'LAB';
  sink: ArchiveFileSink;
  now?: () => Date;
}): Promise<WorkspaceExportResult> => {
  const { isStorageFull } = await savePapersForExport({
    database,
    history,
    message: 'Exported with the workspace',
    now,
  });
  const recordVersions = advanceRecordVersions(
    await readLocalWorkspace(database, await backup.getRecordVersions()),
  );
  const manifest = await buildWorkspaceArchive(
    {
      ...createDatabaseRecordSource(database),
      ...(workspaceMode === undefined ? {} : { workspaceMode }),
      recordVersions,
      history,
    },
    sink,
  );
  return { manifest, recordVersions, isStorageFull };
};

export const exportWorkspaceZip = async (
  options: Omit<Parameters<typeof exportWorkspace>[0], 'sink'>,
): Promise<WorkspaceExportResult & { zip: Blob }> => {
  const writer = createWorkspaceZipWriter();
  const result = await exportWorkspace({ ...options, sink: writer.add });
  return { ...result, zip: writer.finish() };
};
