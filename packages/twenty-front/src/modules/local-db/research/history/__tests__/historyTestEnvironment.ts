import 'fake-indexeddb/auto';

import { webcrypto } from 'node:crypto';
import { deserialize, serialize } from 'node:v8';
import { TextDecoder, TextEncoder } from 'node:util';

import Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  PAPER_OBJECT_NAMES,
  type PaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { OBJECTS_OUTSIDE_PAPER_VERSIONS } from '@/local-db/research/submission/submissionObjectSpecs';

// jsdom has no Web Crypto digest, and the shared test setup copies through
// JSON, which would turn stored image bytes into plain objects.
Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: webcrypto,
});
Object.assign(globalThis, {
  TextDecoder,
  TextEncoder,
  structuredClone: <T>(value: T): T => deserialize(serialize(value)) as T,
});

export const MANUSCRIPT_ID = 'manuscript-1';

export const openRecordsDatabase = (name = 'history-test-records'): Dexie => {
  const database = new Dexie(name);
  database
    .version(1)
    .stores(
      Object.fromEntries(
        [...PAPER_OBJECT_NAMES, ...OBJECTS_OUTSIDE_PAPER_VERSIONS].map(
          (objectName) => [objectName, '&id, manuscriptId, deletedAt'],
        ),
      ),
    );
  return database;
};

const stamp = {
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};

export const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7]);
export const PNG_DATA_URL = `data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`;

export const buildPaper = (): Record<string, DataSourceRecord[]> => ({
  manuscript: [
    {
      ...stamp,
      id: MANUSCRIPT_ID,
      name: 'Aerosol optics',
      targetJournalId: 'journal-1',
      submissionExtras: '{"a":1}',
      notes: 'Ask about figure 2',
      position: 3,
    },
  ],
  manuscriptSection: [
    {
      ...stamp,
      id: 'section-1',
      manuscriptId: MANUSCRIPT_ID,
      name: 'Introduction',
      content: 'Dust travels far.',
      orderIndex: 0,
    },
    {
      ...stamp,
      id: 'section-2',
      manuscriptId: MANUSCRIPT_ID,
      name: 'Methods',
      content: 'We measured it.',
      orderIndex: 1,
    },
  ],
  figure: [
    {
      ...stamp,
      id: 'figure-1',
      manuscriptId: MANUSCRIPT_ID,
      name: 'Map',
      caption: 'Site map',
      imageUrl: PNG_DATA_URL,
    },
  ],
  reference: [
    {
      ...stamp,
      id: 'reference-1',
      manuscriptId: MANUSCRIPT_ID,
      name: 'On dust',
      citationKey: 'li2017',
    },
  ],
  journalTemplate: [
    { ...stamp, id: 'journal-1', name: 'AMT', citationStyleId: 'copernicus' },
  ],
});

export const writePaper = async (
  database: Dexie,
  paperRecords: PaperRecords,
) => {
  for (const [objectName, records] of Object.entries(paperRecords)) {
    await database.table(objectName).bulkPut(records);
  }
};
