import Dexie, { type Table } from 'dexie';

import {
  type DataSource,
  type DataSourceAggregateArgs,
  type DataSourceAggregateResult,
  type DataSourceBundle,
  type DataSourceContext,
  type DataSourceFindManyArgs,
  type DataSourceFindOneArgs,
  type DataSourceObject,
  type DataSourceRecord,
  type DataSourceRecordPage,
  type DataSourceSearchArgs,
  type DataSourceSearchPage,
  buildActorFromContext,
  computeAggregate,
  computeDuplicates,
  computeSearch,
  decodeCursor,
  encodeCursor,
  applyDataSourceRecordPosition,
  filterToPredicate,
  orderByToComparator,
} from 'twenty-shared/data-source';
import { FieldMetadataType } from 'twenty-shared/types';

import {
  createRecordBases,
  type HeldBase,
} from '@/local-db/data-source/recordBases';
import {
  askSaveConflict,
  type SaveConflict,
} from '@/local-db/data-source/saveConflicts';
import {
  RecordNotFoundError,
  trackDataSourceSave,
  trackDataSourceUpdate,
} from '@/local-db/data-source/saveActivity';
import { withPlainSaveErrors } from '@/local-db/data-source/saveErrors';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';

// One Dexie table per `nameSingular` from the bundle.
// Indexes are derived from field metadata:
// - `id` is always the primary key (records are `{id, ...}`)
// - `deletedAt` / `updatedAt` / `createdAt` are always indexed for soft-delete
//   and cursor-by-time access
// - scalar non-composite fields with `isUnique` get a unique index
// - many-to-one join columns get an index for relation lookups
//
// The full Twenty filter language is evaluated in JS via `filterToPredicate`;
// Dexie indexes only narrow the candidate set. This trades raw speed for
// 1:1 compatibility with the in-memory adapter (and any future Convex one).

const ALWAYS_INDEXED = ['updatedAt', 'createdAt', 'deletedAt'] as const;

// Whole data tables and JSON. As an index each would be stored a second time
// as one enormous key, and nothing looks a record up by them.
const NEVER_INDEXED = new Set([
  'dataTable',
  'dataLinks',
  'namedValues',
  'optionalGroups',
  'contributorDetails',
  'researchAssets',
  'submissionPackage',
]);

const indexableFieldNames = (object: DataSourceObject): string[] => {
  const indexes = new Set<string>(ALWAYS_INDEXED);
  for (const field of object.fields) {
    if (!field.isActive || NEVER_INDEXED.has(field.name)) continue;
    if (field.type === FieldMetadataType.RELATION && field.relation) {
      indexes.add(`${field.name}Id`);
      continue;
    }
    if (
      field.type === FieldMetadataType.TEXT ||
      field.type === FieldMetadataType.UUID ||
      field.type === FieldMetadataType.NUMBER ||
      field.type === FieldMetadataType.NUMERIC ||
      field.type === FieldMetadataType.DATE ||
      field.type === FieldMetadataType.DATE_TIME ||
      field.type === FieldMetadataType.RATING ||
      field.type === FieldMetadataType.POSITION ||
      field.type === FieldMetadataType.SELECT
    ) {
      indexes.add(field.name);
    }
  }
  return [...indexes];
};

const tableSchemaForObject = (object: DataSourceObject): string => {
  const indexes = indexableFieldNames(object);
  // Dexie schema string: `&id, idx1, idx2, …` (`&` = primary key).
  return ['&id', ...indexes].join(', ');
};

const includesDeletedClause = (
  filter: DataSourceFindOneArgs['filter'] | null | undefined,
): boolean => {
  if (!filter || typeof filter !== 'object') return false;
  const candidate = filter as Record<string, unknown>;
  if (typeof candidate.deletedAt === 'object' && candidate.deletedAt !== null) {
    return true;
  }
  if (Array.isArray(candidate.or)) {
    return candidate.or.some((subFilter) =>
      includesDeletedClause(subFilter as DataSourceFindOneArgs['filter']),
    );
  }
  return false;
};

type DexieDatabaseHandle = Dexie & {
  table: (name: string) => Table<DataSourceRecord, string>;
};

export type DexieDataSourceOptions = {
  bundle: DataSourceBundle;
  databaseName?: string;
  schemaVersion?: number;
};

export type DexieDataSource = DataSource & {
  readonly db: DexieDatabaseHandle;
  reset: (seed?: Record<string, DataSourceRecord[]>) => Promise<void>;
  // Call while a form keeps text: a save of these fields is then compared with
  // what the form started from, not with what was read behind it since.
  holdBase: (
    objectName: string,
    id: string,
    values: Record<string, unknown>,
  ) => HeldBase;
};

// Only these two need the other records of the table.
const needsRecordPositions = (input: Record<string, unknown>): boolean =>
  input.position === 'first' || input.position === 'last';

export const createDexieDataSource = ({
  bundle,
  databaseName = 'twenty-data-source',
  schemaVersion = 1,
}: DexieDataSourceOptions): DexieDataSource => {
  const db = new Dexie(databaseName) as DexieDatabaseHandle;

  const stores: Record<string, string> = {};
  for (const object of bundle.objects.filter((object) => object.isActive)) {
    stores[object.nameSingular] = tableSchemaForObject(object);
  }
  db.version(schemaVersion).stores(stores);
  db.on('versionchange', () => {
    db.close();
  });

  const tableFor = (objectName: string): Table<DataSourceRecord, string> => {
    if (!bundle.objectsByNameSingular.has(objectName)) {
      throw new Error(`Unknown object in DexieDataSource: ${objectName}`);
    }
    return db.table(objectName);
  };

  const bases = createRecordBases();
  const database: Dexie = db;

  const announce = (objectName: string, recordIds: string[]) => {
    if (recordIds.length > 0) {
      announceWorkspaceChange({ databaseName, objectName, recordIds });
    }
  };

  // Reading a record and writing it back happens in one transaction, so two
  // overlapping saves cannot each work from the state before the other.
  const inTransaction = <TResult>(
    table: Table<DataSourceRecord, string>,
    save: () => Promise<TResult>,
  ): Promise<TResult> =>
    withPlainSaveErrors(() => database.transaction('rw', table, save));

  const inTrackedTransaction = <TResult>(
    table: Table<DataSourceRecord, string>,
    save: () => Promise<TResult>,
  ): Promise<TResult> => trackDataSourceSave(() => inTransaction(table, save));

  const fetchRecords = async (
    objectName: string,
    args: { filter?: DataSourceFindManyArgs['filter'] },
  ): Promise<DataSourceRecord[]> => {
    const table = tableFor(objectName);
    const all = await table.toArray();
    const showDeleted = includesDeletedClause(args.filter ?? undefined);
    const visible = showDeleted
      ? all
      : all.filter(
          (record) =>
            record.deletedAt === null || record.deletedAt === undefined,
        );
    const predicate = filterToPredicate(args.filter ?? undefined);
    return visible.filter(predicate);
  };

  const findMany = async (
    objectName: string,
    args: DataSourceFindManyArgs,
  ): Promise<DataSourceRecordPage> => {
    const startedAt = bases.startReading();
    const matched = await fetchRecords(objectName, args);
    const sorted = [...matched].sort(orderByToComparator(args.orderBy ?? null));

    const offset = args.offset ?? 0;
    const startCursor = decodeCursor(args.after);
    const baseIndex = (startCursor !== null ? startCursor + 1 : 0) + offset;
    const limit =
      typeof args.first === 'number'
        ? args.first
        : typeof args.last === 'number'
          ? args.last
          : sorted.length - baseIndex;

    const slice = sorted.slice(baseIndex, baseIndex + limit);
    bases.noteRead(objectName, slice, startedAt);
    const startIndex = baseIndex;
    const endIndex = baseIndex + slice.length - 1;

    return {
      records: slice,
      pageInfo: {
        hasNextPage: baseIndex + slice.length < sorted.length,
        hasPreviousPage: startIndex > 0,
        startCursor: slice.length > 0 ? encodeCursor(startIndex) : null,
        endCursor: slice.length > 0 ? encodeCursor(endIndex) : null,
      },
      totalCount: matched.length,
    };
  };

  const findOne = async (
    objectName: string,
    args: DataSourceFindOneArgs,
  ): Promise<DataSourceRecord | null> => {
    const startedAt = bases.startReading();
    const matched = await fetchRecords(objectName, args);
    bases.noteRead(objectName, matched.slice(0, 1), startedAt);
    return matched[0] ?? null;
  };

  const createOne = async (
    objectName: string,
    input: Record<string, unknown>,
    context: DataSourceContext,
  ): Promise<DataSourceRecord> => {
    const table = tableFor(objectName);
    const created = await inTrackedTransaction(table, async () => {
      const normalizedInput = applyDataSourceRecordPosition(
        input,
        needsRecordPositions(input) ? await table.toArray() : [],
      );
      const now = new Date().toISOString();
      const actor = buildActorFromContext(context);
      const record: DataSourceRecord = {
        id:
          typeof normalizedInput.id === 'string'
            ? normalizedInput.id
            : crypto.randomUUID(),
        ...normalizedInput,
        ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}),
        ...(normalizedInput.createdBy === undefined
          ? { createdBy: actor, updatedBy: actor }
          : {}),
        createdAt:
          typeof normalizedInput.createdAt === 'string'
            ? normalizedInput.createdAt
            : now,
        updatedAt: now,
        deletedAt: null,
      } as DataSourceRecord;
      await table.put(record);
      return record;
    });
    bases.noteWritten(objectName, created);
    announce(objectName, [created.id]);
    return created;
  };

  type UpdateOutcome =
    | { saved: DataSourceRecord; writtenFields: string[] }
    | { conflict: SaveConflict };

  const updateOne = (
    objectName: string,
    id: string,
    input: Record<string, unknown>,
    context: DataSourceContext,
  ): Promise<DataSourceRecord> =>
    trackDataSourceUpdate(`${objectName}/${id}`, input, (inputToSave) =>
      saveUpdate(objectName, id, inputToSave, context),
    );

  const saveUpdate = async (
    objectName: string,
    id: string,
    input: Record<string, unknown>,
    context: DataSourceContext,
  ): Promise<DataSourceRecord> => {
    const table = tableFor(objectName);
    let hasTakenTheirs = false;
    let pendingInput = input;
    let answered: Record<string, unknown> = {};
    let isDeletionAnswered = false;

    // Asks at most once for each version another tab saves in the meantime.
    for (;;) {
      const outcome = await inTransaction<UpdateOutcome>(table, async () => {
        const existing = await table.get(id);
        if (!existing) {
          throw new RecordNotFoundError(`${objectName} not found: ${id}`);
        }

        if (
          existing.deletedAt &&
          !isDeletionAnswered &&
          !('deletedAt' in pendingInput) &&
          bases.wasLive(objectName, id)
        ) {
          return {
            conflict: {
              kind: 'DELETED',
              objectName,
              record: existing,
              fields: Object.entries(pendingInput)
                .filter(([, value]) => typeof value === 'string')
                .map(([name, mine]) => ({
                  name,
                  mine,
                  theirs: existing[name],
                })),
            },
          };
        }

        const compared = bases.compare(
          objectName,
          existing,
          pendingInput,
          answered,
        );
        if (compared.conflicts.length > 0) {
          return {
            conflict: {
              kind: 'CHANGED',
              objectName,
              record: existing,
              fields: compared.conflicts,
            },
          };
        }
        if (Object.keys(compared.input).length === 0) {
          return { saved: existing, writtenFields: [] };
        }

        const normalizedInput = applyDataSourceRecordPosition(
          compared.input,
          needsRecordPositions(compared.input) ? await table.toArray() : [],
        );
        const next: DataSourceRecord = {
          ...existing,
          ...normalizedInput,
          ...(normalizedInput.updatedBy === undefined
            ? { updatedBy: buildActorFromContext(context) }
            : {}),
          id: existing.id,
          updatedAt: new Date().toISOString(),
        };
        await table.put(next);
        return { saved: next, writtenFields: Object.keys(compared.input) };
      });

      if ('saved' in outcome) {
        bases.noteWritten(objectName, outcome.saved, outcome.writtenFields);
        if (outcome.writtenFields.length > 0) announce(objectName, [id]);
        // The forms here still show the text that was given up.
        if (hasTakenTheirs) {
          announceWorkspaceChange(
            { databaseName, objectName, recordIds: [id] },
            { isUnknownHere: true },
          );
        }
        return outcome.saved;
      }

      const { conflict } = outcome;
      const choice = await askSaveConflict(conflict);
      if (choice === 'THEIRS') hasTakenTheirs = true;
      const fieldNames = conflict.fields.map(({ name }) => name);
      if (conflict.kind === 'DELETED') {
        isDeletionAnswered = true;
        pendingInput =
          choice === 'MINE' ? { ...pendingInput, deletedAt: null } : {};
      } else if (choice === 'MINE') {
        answered = {
          ...answered,
          ...Object.fromEntries(
            conflict.fields.map(({ name, theirs }) => [name, theirs]),
          ),
        };
      } else {
        pendingInput = bases.leaveOut(pendingInput, fieldNames);
      }
    }
  };

  const deleteOne = async (
    objectName: string,
    id: string,
  ): Promise<DataSourceRecord> => {
    const table = tableFor(objectName);
    const deleted = await inTrackedTransaction(table, async () => {
      const existing = await table.get(id);
      if (!existing) throw new Error(`${objectName} not found: ${id}`);
      const now = new Date().toISOString();
      const next: DataSourceRecord = {
        ...existing,
        deletedAt: now,
        updatedAt: now,
      };
      await table.put(next);
      return next;
    });
    bases.noteWritten(objectName, deleted);
    announce(objectName, [id]);
    return deleted;
  };

  const destroyOne = async (
    objectName: string,
    id: string,
  ): Promise<{ id: string }> => {
    const table = tableFor(objectName);
    await trackDataSourceSave(() =>
      withPlainSaveErrors(() => table.delete(id)),
    );
    announce(objectName, [id]);
    return { id };
  };

  const restoreMany = async (
    objectName: string,
    args: DataSourceFindOneArgs,
  ): Promise<Array<{ id: string }>> => {
    const table = tableFor(objectName);
    const restored = await inTrackedTransaction(table, async () => {
      const now = new Date().toISOString();
      const records = (await fetchRecords(objectName, args))
        .filter((record) => Boolean(record.deletedAt))
        .map((record) => ({ ...record, deletedAt: null, updatedAt: now }));
      await table.bulkPut(records);
      return records;
    });
    for (const record of restored) bases.noteWritten(objectName, record);
    const ids = restored.map(({ id }) => id);
    announce(objectName, ids);
    return ids.map((id) => ({ id }));
  };

  const aggregate = async (
    objectName: string,
    args: DataSourceAggregateArgs,
  ): Promise<DataSourceAggregateResult> => {
    const matched = await fetchRecords(objectName, args);
    return computeAggregate(matched, args.fields);
  };

  const search = async (
    args: DataSourceSearchArgs,
    _context: DataSourceContext,
  ): Promise<DataSourceSearchPage> => {
    const sources = await Promise.all(
      bundle.objects
        .filter((object) => object.isActive && object.isSearchable !== false)
        .map(async (object) => {
          const all = await tableFor(object.nameSingular).toArray();
          return {
            objectName: object.nameSingular,
            objectLabelSingular: object.labelSingular,
            records: all.filter(
              (record) =>
                record.deletedAt === null || record.deletedAt === undefined,
            ),
            labelOf: (record: DataSourceRecord): string => {
              const labelField = object.labelIdentifierFieldName;
              if (labelField && typeof record[labelField] === 'string') {
                return record[labelField] as string;
              }
              return record.id;
            },
          };
        }),
    );
    return computeSearch(args, sources);
  };

  const findDuplicates = async (
    objectName: string,
    ids: string[],
  ): Promise<DataSourceRecordPage> => {
    const object = bundle.objectsByNameSingular.get(objectName);
    if (!object || ids.length === 0) {
      return {
        records: [],
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: null,
          endCursor: null,
        },
        totalCount: 0,
      };
    }
    const table = tableFor(objectName);
    const sourceRecords = (await table.bulkGet(ids)).filter(
      (record): record is DataSourceRecord => record !== undefined,
    );
    const allRecords = await table.toArray();
    const duplicates = computeDuplicates(
      sourceRecords,
      allRecords,
      object.duplicateCriteria,
    );
    return {
      records: duplicates,
      pageInfo: {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: duplicates.length > 0 ? encodeCursor(0) : null,
        endCursor:
          duplicates.length > 0 ? encodeCursor(duplicates.length - 1) : null,
      },
      totalCount: duplicates.length,
    };
  };

  return {
    mode: 'dexie',
    db,
    findMany,
    findOne,
    findDuplicates,
    createOne,
    updateOne,
    deleteOne,
    destroyOne,
    restoreMany,
    aggregate,
    search,
    holdBase: bases.hold,
    reset: async (seed: Record<string, DataSourceRecord[]> = {}) => {
      await database.transaction('rw', database.tables, async () => {
        for (const table of database.tables) await table.clear();
        for (const [objectName, records] of Object.entries(seed)) {
          await tableFor(objectName).bulkPut(records);
        }
      });
    },
  };
};
