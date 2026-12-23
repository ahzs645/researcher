import { type Dexie } from 'dexie';
import {
  buildDataSourceBundle,
  type DataSourceBundle,
  type DataSourceRecord,
} from 'twenty-shared/data-source';

import { createDexieDataSource } from '@/local-db/data-source/createDexieDataSource';
import { isStorageFullError } from '@/local-db/data-source/saveErrors';
import {
  augmentObjectMetadataWithResearch,
  getResearchSeedRecords,
  getResearchStarterRecords,
} from '@/local-db/research/bridgeResearchAugmentation';
import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import {
  getResearchSeedMode,
  settleResearchSeedMode,
} from '@/local-db/twenty-local/getResearchSeedMode';

import { mockedCompanyRecords } from '~/testing/mock-data/generated/data/companies/mock-companies-data';
import { mockedNoteRecords } from '~/testing/mock-data/generated/data/notes/mock-notes-data';
import { mockedPersonRecords } from '~/testing/mock-data/generated/data/people/mock-people-data';
import { mockedTaskRecords } from '~/testing/mock-data/generated/data/tasks/mock-tasks-data';
import { mockedWorkspaceMemberRecords } from '~/testing/mock-data/generated/data/workspaceMembers/mock-workspaceMembers-data';
import { mockedStandardObjectMetadataQueryResult } from '~/testing/mock-data/generated/metadata/objects/mock-objects-metadata';

// Shared, lazily-initialized bridge bundle + Dexie DataSource. Module-scoped
// so every provider / hook in bridge mode talks to the same Dexie database
// (otherwise we'd open multiple connections and races).

let cachedBundle: DataSourceBundle | undefined;
let cachedDataSource: ReturnType<typeof createDexieDataSource> | undefined;
let seedPromise: Promise<void> | undefined;

export const getBridgeDataSourceBundle = (): DataSourceBundle => {
  if (cachedBundle === undefined) {
    cachedBundle = buildDataSourceBundle(
      augmentObjectMetadataWithResearch(
        mockedStandardObjectMetadataQueryResult as never,
      ) as never,
    );
  }
  return cachedBundle;
};

// Normalize a generated mocked record (which uses Twenty's GraphQL-shaped
// fields like `__typename`, nested connection edges, etc.) into a flat
// DataSource record. Adapters never see GraphQL shapes — resolvers do the
// wrapping. Strip `__typename` and connection-shaped fields so we don't
// surface them through the executable schema unintentionally.
const toDataSourceRecord = (
  record: Record<string, unknown>,
): DataSourceRecord => {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === '__typename') continue;
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      '__typename' in value &&
      typeof (value as { __typename?: unknown }).__typename === 'string' &&
      ((value as { __typename: string }).__typename as string).endsWith(
        'Connection',
      )
    ) {
      // Drop connection-shaped relation fields; the resolver will re-derive
      // them from joins.
      continue;
    }
    normalized[key] = value;
  }
  if (typeof normalized.id !== 'string') {
    throw new Error('Seed record missing string id');
  }
  return normalized as DataSourceRecord;
};

const buildSeed = (): Record<string, DataSourceRecord[]> => ({
  company: mockedCompanyRecords.map(toDataSourceRecord),
  person: mockedPersonRecords.map(toDataSourceRecord),
  note: mockedNoteRecords.map(toDataSourceRecord),
  task: mockedTaskRecords.map(toDataSourceRecord),
  workspaceMember: mockedWorkspaceMemberRecords.map(toDataSourceRecord),
  // Research objects are authored as flat DataSource records already, so they
  // bypass the GraphQL-shape normalizer above.
  ...(getResearchSeedRecords() as Record<string, DataSourceRecord[]>),
});

// The starter scaffolding seeded into a blank workspace too (journal templates),
// so a fresh workspace can format a paper without first hand-building a template.
const buildStarterSeed = (): Record<string, DataSourceRecord[]> =>
  getResearchStarterRecords() as Record<string, DataSourceRecord[]>;

// Insert a seed map only into tables that hold nothing at all, deleted records
// included, so re-running never clobbers what the user wrote or deleted.
const seedMissingTables = async (
  dataSource: ReturnType<typeof getBridgeDataSource>,
  seed: Record<string, DataSourceRecord[]>,
): Promise<void> => {
  const database: Dexie = dataSource.db;
  await Promise.all(
    Object.entries(seed).map(async ([objectName, records]) => {
      if (records.length === 0) return;
      const table = database.table(objectName);
      await database.transaction('rw', table, async () => {
        if ((await table.count()) === 0) await table.bulkPut(records);
      });
    }),
  );
};

// Built-in journal profiles are product-owned templates, but a researcher can
// edit them too (submission checklists, style tweaks). Merge additively on
// every boot — fill only fields the record has never set — so returning
// workspaces gain new typography and page-layout fields WITHOUT losing the
// edits they made since. Records with user-created ids remain untouched.
const isMissingValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.length === 0);

const synchronizeBuiltInJournalTemplates = async (
  dataSource: ReturnType<typeof getBridgeDataSource>,
): Promise<void> => {
  const journalTemplates = buildStarterSeed().journalTemplate ?? [];
  if (journalTemplates.length === 0) return;
  const database: Dexie = dataSource.db;
  const table = database.table('journalTemplate');
  await database.transaction('rw', table, async () => {
    for (const seed of journalTemplates) {
      const existing = await table.get(seed.id);
      if (existing === undefined) {
        await table.put(seed);
        continue;
      }
      const backfill: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(seed)) {
        if (key === 'id' || key === 'createdAt' || key === 'updatedAt')
          continue;
        if (isMissingValue(existing[key]) && !isMissingValue(value)) {
          backfill[key] = value;
        }
      }
      if (Object.keys(backfill).length > 0) {
        await table.put({
          ...existing,
          ...backfill,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  });
};

export const getBridgeDataSource = () => {
  if (cachedDataSource === undefined) {
    cachedDataSource = createDexieDataSource({
      bundle: getBridgeDataSourceBundle(),
      databaseName: getBridgeDatabaseNames(getResearchSeedMode()).records,
      // Bumped as the research schema evolves so existing visitors get an
      // additive Dexie upgrade instead of a same-version schema-diff error:
      //   1 → 2  research objects added
      //   2 → 3  research relations added (new `<field>Id` join-column indexes)
      //   3 → 4  applicationRequirement checklist object + relation
      //   4 → 5  applicantProfile / applicationSection / reusableAnswer objects,
      //          project↔application + opportunity provenance relations, and
      //          opportunityKind/eligibility fields
      //   5 → 6  manuscript authoring: manuscriptSection / figure / reference /
      //          journalTemplate objects + their relations
      //   6 → 7  obligations tracker: obligation / obligationDocument +
      //          projectMembership (researcher↔project roster) objects and
      //          their relations
      //   7 → 8  journal export page-layout and typography fields
      //   8 → 9  figure.diagramSource (Mermaid) and journal.titlePageTemplate
      //   9 → 10 journal.paragraphFirstLineIndent
      //   10 → 11 a dataset's table and where it came from, chart links, named
      //          numbers and optional groups
      //   11 → 12 comments on a paper and Word files under review:
      //          manuscriptComment + its relation, wordReview
      //   12 → 13 submissionRound / reviewerComment objects, and fields for the
      //          submission package
      //   13 → 14 chartStyle, the looks saved for charts
      schemaVersion: 14,
    });
  }
  return cachedDataSource;
};

// One-shot seed. A workspace starts blank but for the starter format library
// (journal templates), so a paper can be formatted from day one. The sample
// dataset only ever goes into the demo's own database. Both keep the user's
// changes: only tables that hold nothing are filled, and nothing is cleared.
export const ensureBridgeDataSourceSeeded = async (): Promise<void> => {
  if (seedPromise !== undefined) return seedPromise;
  const seedMode = settleResearchSeedMode();
  const dataSource = getBridgeDataSource();
  seedPromise = (async () => {
    try {
      await seedMissingTables(
        dataSource,
        seedMode === 'demo' ? buildSeed() : buildStarterSeed(),
      );
      await synchronizeBuiltInJournalTemplates(dataSource);
    } catch (error) {
      // With no space left the starter formats can wait: the papers that are
      // here must still open, if only to be downloaded.
      if (!isStorageFullError(error)) throw error;
    }
  })();
  return seedPromise;
};

export const isBridgeDemoOpen = (): boolean =>
  getBridgeDataSource().db.name === getBridgeDatabaseNames('demo').records;

export const closeBridgeDataSourceForReset = (): void => {
  cachedDataSource?.db.close();
  cachedDataSource = undefined;
  seedPromise = undefined;
};
