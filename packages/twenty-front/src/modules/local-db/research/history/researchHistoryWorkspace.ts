import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';

import {
  type PaperRecords,
  readPaperRecords,
} from './researchHistoryPaperRecords';
import {
  restoreSavePoint,
  type RestoreResult,
  type RestoreScope,
} from './researchHistoryRestore';
import {
  createSavePoint,
  type CreateSavePointResult,
} from './researchHistorySavePoints';
import { getResearchHistoryStore } from './researchHistoryStore';
import { type SavePoint, type SavePointKind } from './researchHistoryTypes';

// Save points are made from the records kept in this browser. That is where
// every paper lives in both data modes; without them there is nothing to save.
export const isResearchHistoryAvailable = (): boolean =>
  isTwentyDataBridgeMode();

export const getWorkspaceHistoryStore = () =>
  getResearchHistoryStore(getBridgeDataSource().db.name);

export const readCurrentPaper = (manuscriptId: string): Promise<PaperRecords> =>
  readPaperRecords(getBridgeDataSource().db, manuscriptId);

export const recordSavePoint = async ({
  manuscriptId,
  kind,
  message,
  paperRecords,
}: {
  manuscriptId: string;
  kind: SavePointKind;
  message: string;
  // The paper as it was read earlier, when that is the version meant.
  paperRecords?: PaperRecords;
}): Promise<CreateSavePointResult> =>
  createSavePoint({
    store: getWorkspaceHistoryStore(),
    manuscriptId,
    paperRecords: paperRecords ?? (await readCurrentPaper(manuscriptId)),
    kind,
    message,
  });

export const restoreFromSavePoint = async (
  savePoint: SavePoint,
  scope: RestoreScope,
  messages: { beforeMessage: string; afterMessage: string },
): Promise<RestoreResult> => {
  const { db } = getBridgeDataSource();
  const result = await restoreSavePoint({
    database: db,
    store: getWorkspaceHistoryStore(),
    savePoint,
    scope,
    ...messages,
  });
  if (result.status === 'RESTORED') {
    // Written past the data source, so nothing else tells open editors, here
    // and in other tabs, that the text they hold is no longer the stored one.
    for (const [objectName, recordIds] of Object.entries(
      result.changedRecordIds,
    )) {
      announceWorkspaceChange(
        { databaseName: db.name, objectName, recordIds },
        { isUnknownHere: true },
      );
    }
  }
  return result;
};
