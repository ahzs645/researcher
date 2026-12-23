import Dexie from 'dexie';

type StoredRecord = { deletedAt?: unknown } & Record<string, unknown>;

export type StoredTables = Record<string, StoredRecord[]>;

export type BridgeDatabaseSummary = {
  paperNames: string[];
  sectionCount: number;
  figureCount: number;
  referenceCount: number;
  savePointCount: number;
};

// Opened without a schema, so a database is read as it is: not created when it
// is missing, and not upgraded when it is old.
const withStoredDatabase = async <TResult>(
  databaseName: string,
  read: (database: Dexie) => Promise<TResult>,
): Promise<TResult | null> => {
  if (!(await Dexie.exists(databaseName))) return null;
  const database = new Dexie(databaseName);
  try {
    await database.open();
    return await read(database);
  } finally {
    database.close();
  }
};

const isLive = ({ deletedAt }: StoredRecord): boolean =>
  deletedAt === null || deletedAt === undefined;

const readLive = async (
  database: Dexie,
  tableName: string,
): Promise<StoredRecord[]> =>
  database.tables.some(({ name }) => name === tableName)
    ? (await database.table<StoredRecord>(tableName).toArray()).filter(isLive)
    : [];

// Null when there is no such database.
export const readStoredTables = (
  databaseName: string,
): Promise<StoredTables | null> =>
  withStoredDatabase(databaseName, async (database) =>
    Object.fromEntries(
      await Promise.all(
        database.tables.map(
          async (table) =>
            [table.name, (await table.toArray()) as StoredRecord[]] as const,
        ),
      ),
    ),
  );

export const countStoredPapers = async (
  databaseName: string,
): Promise<number> =>
  (await withStoredDatabase(
    databaseName,
    async (database) => (await readLive(database, 'manuscript')).length,
  )) ?? 0;

export const summarizeBridgeDatabase = async (
  recordsDatabaseName: string,
  historyDatabaseName: string,
): Promise<BridgeDatabaseSummary | null> => {
  const savePointCount = await withStoredDatabase(
    historyDatabaseName,
    async (database) =>
      database.tables.some(({ name }) => name === 'savePoint')
        ? database.table('savePoint').count()
        : 0,
  );

  return withStoredDatabase(recordsDatabaseName, async (database) => ({
    paperNames: (await readLive(database, 'manuscript')).map(({ name }) =>
      typeof name === 'string' && name.trim().length > 0
        ? name
        : 'Untitled manuscript',
    ),
    sectionCount: (await readLive(database, 'manuscriptSection')).length,
    figureCount: (await readLive(database, 'figure')).length,
    referenceCount: (await readLive(database, 'reference')).length,
    savePointCount: savePointCount ?? 0,
  }));
};
