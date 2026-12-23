import {
  buildEveryField,
  readAllRecords,
} from '@/local-db/research/workspace-archive/__tests__/workspaceTestEnvironment';

import Dexie from 'dexie';
import {
  type DataSourceBundle,
  type DataSourceRecord,
} from 'twenty-shared/data-source';

import {
  closeBridgeDataSourceForReset,
  getBridgeDataSource,
  getBridgeDataSourceBundle,
} from '@/local-db/data-source/buildBridgeDataSource';
import { createDexieDataSource } from '@/local-db/data-source/createDexieDataSource';

// What each version added. The app keeps one description of its tables, and
// the browser brings a workspace of any earlier version up to it in one go.
const ADDED: Record<number, { objects: string[]; fields: string[] }> = {
  11: {
    objects: [],
    fields: [
      'dataset.dataTable',
      'dataset.sourceFileName',
      'dataset.sourceNote',
      'dataset.dataDate',
      'dataset.contentHash',
      'manuscript.namedValues',
      'manuscript.optionalGroups',
      'manuscriptSection.optionalGroup',
      'figure.optionalGroup',
      'figure.dataLinks',
      'reference.optionalGroup',
    ],
  },
  12: { objects: ['manuscriptComment', 'wordReview'], fields: [] },
  13: {
    objects: ['submissionRound', 'reviewerComment'],
    fields: [
      'manuscript.contributorDetails',
      'manuscript.researchAssets',
      'manuscriptSection.refKey',
      'journalTemplate.submissionPackage',
    ],
  },
  14: { objects: ['chartStyle'], fields: [] },
};

const bundleOf = (version: number): DataSourceBundle => {
  const later = Object.entries(ADDED)
    .filter(([added]) => Number(added) > version)
    .map(([, addition]) => addition);
  const objects = new Set(later.flatMap(({ objects: names }) => names));
  const fields = new Set(later.flatMap(({ fields: names }) => names));
  const bundle = getBridgeDataSourceBundle();
  return {
    ...bundle,
    objects: bundle.objects
      .filter(({ nameSingular }) => !objects.has(nameSingular))
      .map((object) => ({
        ...object,
        fields: object.fields.filter(
          ({ name }) => !fields.has(`${object.nameSingular}.${name}`),
        ),
      })),
  };
};

const recordsOf = (version: number): Record<string, DataSourceRecord[]> => {
  const known = new Map(
    bundleOf(version).objects.map(({ nameSingular, fields }) => [
      nameSingular,
      new Set(fields.map(({ name }) => name)),
    ]),
  );
  const removed = new Set(
    Object.entries(ADDED)
      .filter(([added]) => Number(added) > version)
      .flatMap(([, { fields }]) => fields),
  );
  return Object.fromEntries(
    Object.entries(buildEveryField())
      .filter(([objectName]) => known.has(objectName))
      .map(([objectName, records]) => [
        objectName,
        records.map(
          (record) =>
            Object.fromEntries(
              Object.entries(record).filter(
                ([name]) => !removed.has(`${objectName}.${name}`),
              ),
            ) as DataSourceRecord,
        ),
      ]),
  );
};

const DATABASE_NAME = 'twenty-bridge-data-source-user';

describe('opening a workspace of an earlier version', () => {
  let databaseName = DATABASE_NAME;

  beforeEach(async () => {
    window.history.pushState({}, '', '/');
    closeBridgeDataSourceForReset();
    databaseName = getBridgeDataSource().db.name;
    closeBridgeDataSourceForReset();
    await Dexie.delete(databaseName);
  });
  afterEach(async () => {
    closeBridgeDataSourceForReset();
    await Dexie.delete(databaseName);
  });

  // 10 is what everyone has who used the app before these additions.
  it.each([10, 11, 12, 13])(
    'keeps every record of version %i',
    async (version) => {
      const records = recordsOf(version);
      const { db: old } = createDexieDataSource({
        bundle: bundleOf(version),
        databaseName,
        schemaVersion: version,
      });
      for (const [objectName, objectRecords] of Object.entries(records)) {
        await old.table(objectName).bulkAdd(objectRecords);
      }
      const tableNames = old.tables.map(({ name }) => name);
      expect(tableNames).not.toContain('chartStyle');
      old.close();

      const { db } = getBridgeDataSource();
      const after = await readAllRecords(db);
      expect(db.verno).toBe(14);
      for (const [objectName, objectRecords] of Object.entries(records)) {
        expect(after[objectName]).toEqual(
          [...objectRecords].sort((first, second) =>
            first.id < second.id ? -1 : 1,
          ),
        );
      }

      // What the later versions added is there to be written to and searched.
      const everything = buildEveryField();
      for (const [added, { objects, fields }] of Object.entries(ADDED)) {
        if (Number(added) <= version) continue;
        for (const objectName of objects) {
          expect(await db.table(objectName).count()).toBe(0);
          await db.table(objectName).bulkAdd(everything[objectName]);
          expect(await db.table(objectName).count()).toBeGreaterThan(0);
        }
        for (const field of fields) {
          const [objectName, name] = field.split('.');
          const [record] = everything[objectName];
          await db.table(objectName).put(record);
          expect((await db.table(objectName).get(record.id))[name]).toEqual(
            record[name],
          );
        }
      }
      expect(
        await db
          .table('reviewerComment')
          .where('manuscriptId')
          .equals('x')
          .count(),
      ).toBe(0);
    },
  );
});
