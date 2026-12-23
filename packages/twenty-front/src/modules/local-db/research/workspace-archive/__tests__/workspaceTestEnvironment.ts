// First, because it gives jsdom the Web Crypto and storage the code needs.
import {
  buildPaper,
  PNG_BYTES,
  PNG_DATA_URL,
  writePaper,
} from '@/local-db/research/history/__tests__/historyTestEnvironment';

import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';
import { FieldMetadataType } from 'twenty-shared/types';

import { getBridgeDataSourceBundle } from '@/local-db/data-source/buildBridgeDataSource';
import { createDexieDataSource } from '@/local-db/data-source/createDexieDataSource';
import { createResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';

import { exportWorkspaceZip } from '@/local-db/research/workspace-archive/workspaceExport';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
  type WorkspaceImportStores,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { type MergeChoice } from '@/local-db/research/workspace-archive/workspaceMergePlan';
import { WORKSPACE_ARCHIVE_OBJECTS } from '@/local-db/research/workspace-archive/workspaceArchiveObjects';
import { readWorkspaceArchive } from '@/local-db/research/workspace-archive/workspaceArchiveRead';
import { createWorkspaceBackupStore } from '@/local-db/research/workspace-archive/workspaceBackupStore';
import { byteSourceFromBytes } from '@/local-db/research/workspace-archive/workspaceZipReader';

export { buildPaper, PNG_BYTES, PNG_DATA_URL, writePaper };

export type TestWorkspace = WorkspaceImportStores & {
  name: string;
  close: () => void;
};

export const openTestWorkspace = (name: string): TestWorkspace => {
  const { db } = createDexieDataSource({
    bundle: getBridgeDataSourceBundle(),
    databaseName: name,
  });
  const history = createResearchHistoryStore(`${name}-history`);
  const backup = createWorkspaceBackupStore(`${name}-backup`);
  return {
    name,
    database: db,
    history,
    backup,
    close: () => {
      db.close();
      history.close();
      backup.close();
    },
  };
};

// jsdom's Blob cannot give its bytes back, but FileReader can read it.
export const blobBytes = (blob: Blob): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

// A clock that moves on a second each time it is asked.
export const createClock = (start = '2026-02-01T00:00:00.000Z') => {
  let time = Date.parse(start);
  return () => {
    time += 1000;
    return new Date(time);
  };
};

const sharedClock = createClock();

export const exportBytes = async (
  workspace: TestWorkspace,
): Promise<Uint8Array> => {
  const { zip, recordVersions } = await exportWorkspaceZip({
    stores: workspace,
    workspaceMode: 'LAB',
    now: sharedClock,
  });
  await workspace.backup.setRecordVersions(recordVersions);
  return blobBytes(zip);
};

export const importBytes = async (
  workspace: TestWorkspace,
  bytes: Uint8Array,
  choose: MergeChoice | ((key: string) => MergeChoice) | undefined = undefined,
) => {
  const review = await reviewWorkspaceImport(
    workspace,
    await readWorkspaceArchive(byteSourceFromBytes(bytes)),
  );
  const choices = new Map<string, MergeChoice>();
  for (const { decision, key } of review.plan.entries) {
    if (decision !== 'ASK' || choose === undefined) continue;
    choices.set(key, typeof choose === 'string' ? choose : choose(key));
  }
  const result = await applyWorkspaceImport({
    stores: workspace,
    review,
    choices,
    sourceName: 'test.zip',
    now: sharedClock,
  });
  return { review, result };
};

export const readAllRecords = async (
  database: Dexie,
): Promise<Record<string, DataSourceRecord[]>> => {
  const all: Record<string, DataSourceRecord[]> = {};
  for (const objectName of WORKSPACE_ARCHIVE_OBJECTS) {
    all[objectName] = await database.table(objectName).orderBy('id').toArray();
  }
  return all;
};

export const editRecord = async (
  { database }: TestWorkspace,
  objectName: string,
  recordId: string,
  changes: Record<string, unknown>,
) => {
  await database.table(objectName).update(recordId, {
    ...changes,
    updatedAt: sharedClock().toISOString(),
  });
};

const valueFor = (type: string, fieldName: string, index: number): unknown => {
  switch (type) {
    case FieldMetadataType.NUMBER:
    case FieldMetadataType.NUMERIC:
    case FieldMetadataType.POSITION:
      return index + 0.25;
    case FieldMetadataType.BOOLEAN:
      return index === 0;
    case FieldMetadataType.DATE:
      return '2026-05-01';
    case FieldMetadataType.DATE_TIME:
      return '2026-05-01T10:00:00.000Z';
    case FieldMetadataType.CURRENCY:
      return { amountMicros: 1_500_000, currencyCode: 'CAD' };
    case FieldMetadataType.LINKS:
      return {
        primaryLinkUrl: 'https://example.org',
        primaryLinkLabel: 'Example',
        secondaryLinks: [{ url: 'https://example.org/2', label: '' }],
      };
    case FieldMetadataType.MULTI_SELECT:
    case FieldMetadataType.ARRAY:
      return ['A', 'B'];
    case FieldMetadataType.RAW_JSON:
      return { b: 1, a: [null, { $file: 'not a link' }] };
    default:
      return `${fieldName} ${index}\r\nsecond line é ☕\n`;
  }
};

// Two records of every object, with a value in every field. The second one is
// deleted.
export const buildEveryField = (): Record<string, DataSourceRecord[]> =>
  Object.fromEntries(
    getBridgeDataSourceBundle()
      .objects.filter(({ nameSingular }) =>
        WORKSPACE_ARCHIVE_OBJECTS.includes(nameSingular),
      )
      .map(({ nameSingular, fields }) => [
        nameSingular,
        [0, 1].map((index) => {
          const record: Record<string, unknown> = {};
          for (const field of fields) {
            // The server's search index, which a browser workspace never has.
            if (field.type === FieldMetadataType.TS_VECTOR) continue;
            if (field.type === FieldMetadataType.RELATION) {
              if (field.relation) record[`${field.name}Id`] = null;
              continue;
            }
            record[field.name] = valueFor(field.type, field.name, index);
          }
          if (nameSingular === 'figure') {
            record.imageUrl = PNG_DATA_URL;
            record.diagramSource =
              index === 0
                ? '{"graphkit":1,"series":[{"y":[1,2]}]}'
                : 'graph TD; A-->B';
          }
          return {
            ...record,
            id: `${nameSingular.toLowerCase()}-0000-${index}`,
            createdAt: `2026-01-0${index + 1}T00:00:00.000Z`,
            updatedAt: `2026-01-1${index}T00:00:00.000Z`,
            deletedAt: index === 1 ? '2026-01-20T00:00:00.000Z' : null,
            ...(['manuscriptSection', 'figure', 'reference'].includes(
              nameSingular,
            )
              ? { manuscriptId: 'manuscript-0000-0' }
              : {}),
          } as DataSourceRecord;
        }),
      ]),
  );
