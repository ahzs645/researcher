import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';

// For records written past the data source: tells the lists and open editors,
// here and in other tabs, to read them again.
export const announceRecordChanges = (
  changed: { objectName: string; id: string }[],
): void => {
  const { db } = getBridgeDataSource();
  for (const objectName of new Set(
    changed.map((record) => record.objectName),
  )) {
    announceWorkspaceChange(
      {
        databaseName: db.name,
        objectName,
        recordIds: changed
          .filter((record) => record.objectName === objectName)
          .map(({ id }) => id),
      },
      { isUnknownHere: true },
    );
  }
};
