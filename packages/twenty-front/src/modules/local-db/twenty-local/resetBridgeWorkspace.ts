import Dexie from 'dexie';

import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import { closeBridgeSystemDexieForReset } from '@/local-db/data-source/bridgeSystemDexie';
import { closeBridgeDataSourceForReset } from '@/local-db/data-source/buildBridgeDataSource';
import {
  closeResearchHistoryForReset,
  researchHistoryDatabaseName,
} from '@/local-db/research/history/researchHistoryStore';
import {
  closeWorkspaceBackupForReset,
  workspaceBackupDatabaseName,
} from '@/local-db/research/workspace-archive/workspaceBackupStore';
import { getBridgeRelativePathname } from '@/local-db/twenty-local/getBridgeRelativePathname';
import {
  clearResearchSeedMode,
  type ResearchSeedMode,
} from '@/local-db/twenty-local/getResearchSeedMode';

// Automated tests set this session storage key to the word below before they
// open `/reset`, which then erases without asking. A link cannot set it: only a
// script already running on this site can.
export const RESET_CONFIRMATION_STORAGE_KEY = 'researcher-confirm-reset';
export const RESET_CONFIRMATION_WORD = 'erase';

// A paper's save points are kept next to the records they describe.
export const getBridgeHistoryDatabaseName = (mode: ResearchSeedMode): string =>
  researchHistoryDatabaseName(getBridgeDatabaseNames(mode).records);

// What the app remembers about the last backup goes with the workspace.
export const getBridgeBackupDatabaseName = (mode: ResearchSeedMode): string =>
  workspaceBackupDatabaseName(getBridgeDatabaseNames(mode).records);

// `/reset` asks before it erases anything. The address alone does nothing but
// open the question.
export const isBridgeResetPath = (): boolean => {
  if (typeof window === 'undefined') return false;
  const pathname = getBridgeRelativePathname();

  return pathname === '/reset' || pathname.startsWith('/reset/');
};

// Good for one reset: the key is removed as it is read.
export const takeAutomatedResetConfirmation = (): boolean => {
  const confirmation = window.sessionStorage.getItem(
    RESET_CONFIRMATION_STORAGE_KEY,
  );
  window.sessionStorage.removeItem(RESET_CONFIRMATION_STORAGE_KEY);

  return confirmation === RESET_CONFIRMATION_WORD;
};

// Deletes the databases of the workspace or of the demo, never both, and goes
// back to the workspace. The first-run persona picker then shows again.
export const resetBridgeWorkspace = async (
  mode: ResearchSeedMode,
): Promise<void> => {
  closeBridgeDataSourceForReset();
  closeBridgeSystemDexieForReset();
  closeResearchHistoryForReset();
  closeWorkspaceBackupForReset();
  const { records, system } = getBridgeDatabaseNames(mode);
  await Promise.all(
    [
      records,
      system,
      getBridgeHistoryDatabaseName(mode),
      getBridgeBackupDatabaseName(mode),
    ].map((databaseName) => Dexie.delete(databaseName)),
  );
  clearResearchSeedMode();
};
