import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';
import { paperDatasetIds } from '@/local-db/research/linked-data/paperDatasetIds';
import { parseManuscriptExportStyleOverrides } from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import {
  type PortablePaperRecords,
  type PortableSavePoint,
} from '@/local-db/research/manuscript/manuscriptPortableIdentity';
import {
  buildPortableResearchPaperManifest,
  type PortableManuscriptSource,
  type PortableResearchPaperManifest,
} from '@/local-db/research/manuscript/manuscriptPortableManifest';
import { buildPortableManuscriptMetadata } from '@/local-db/research/manuscript/manuscriptPortableMetadata';
import { type PortableZipFiles } from '@/local-db/research/manuscript/manuscriptPortableZip';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import { listComments } from '@/local-db/research/word-review/comments/commentStore';

import { compareText } from './archiveOrder';
import { COPIED_MATERIAL_FIELDS } from './paperZipFields';
import { readLocalPaperParts } from './paperZipMatch';
import { buildSavePointGraph, listLineage } from './sharedSavePoint';
import { addReviewFiles } from './paperZipReviews';
import { writeArchiveHistory } from './workspaceArchiveHistoryWriter';
import {
  encodeArchiveText,
  formatArchiveJson,
} from './workspaceArchiveRecordFiles';
import { savePapersForExport } from './workspaceExport';

const inReadingOrder = (records: DataSourceRecord[]): DataSourceRecord[] =>
  [...records].sort(
    (first, second) =>
      Number(first.orderIndex ?? 0) - Number(second.orderIndex ?? 0) ||
      compareText(String(first.createdAt), String(second.createdAt)) ||
      compareText(first.id, second.id),
  );

const readLinked = async (
  database: Dexie,
  objectName: string,
  id: unknown,
): Promise<DataSourceRecord | undefined> => {
  if (typeof id !== 'string') return undefined;
  const record = await database.table(objectName).get(id);
  return isLiveRecord(record) ? record : undefined;
};

const listSavePointIds = async (
  history: PersistentResearchHistoryStore,
  manuscriptId: string,
): Promise<Pick<PortablePaperRecords, 'headSavePointId' | 'savePoints'>> => {
  const head = await history.getHead(manuscriptId);
  const graph = buildSavePointGraph(
    await history.listSavePoints(manuscriptId),
    await history.listRemovedSavePoints(manuscriptId),
  );
  const savePoints: PortableSavePoint[] = [];
  for (const id of listLineage(graph, head)) {
    const savePoint = graph.kept.get(id) ?? graph.removed.get(id);
    if (savePoint === undefined) continue;
    const { parentIds, kind, createdAt } = savePoint;
    savePoints.push({ id, parentIds, kind, createdAt });
  }
  return {
    ...(head === undefined ? {} : { headSavePointId: head }),
    savePoints: savePoints.sort(
      (first, second) =>
        compareText(second.createdAt, first.createdAt) ||
        compareText(first.id, second.id),
    ),
  };
};

export const readPortablePaperRecords = async (
  database: Dexie,
  history: PersistentResearchHistoryStore,
  manuscriptId: string,
  { includesComments = false }: { includesComments?: boolean } = {},
): Promise<PortablePaperRecords> => {
  const manuscript = await readLinked(database, 'manuscript', manuscriptId);
  if (manuscript === undefined) throw new Error('This paper is not here.');
  const parts = await readLocalPaperParts(database, manuscriptId);
  const datasets: DataSourceRecord[] = [];
  for (const datasetId of paperDatasetIds(manuscript, parts.figures)) {
    const dataset = await readLinked(database, 'dataset', datasetId);
    if (dataset !== undefined) datasets.push(dataset);
  }
  return {
    manuscript,
    sections: inReadingOrder(parts.sections),
    figures: inReadingOrder(parts.figures),
    references: inReadingOrder(parts.references),
    ...(includesComments
      ? { comments: await listComments(database, manuscriptId) }
      : {}),
    journalTemplate: await readLinked(
      database,
      'journalTemplate',
      manuscript.targetJournalId,
    ),
    datasets: datasets.sort((first, second) =>
      compareText(first.id, second.id),
    ),
    project: await readLinked(database, 'project', manuscript.projectId),
    leadAuthor: await readLinked(
      database,
      'researcher',
      manuscript.leadAuthorId,
    ),
    ...(await listSavePointIds(history, manuscriptId)),
  };
};

export const portableSourceFromRecords = (
  records: PortablePaperRecords,
): PortableManuscriptSource => ({
  manuscript: buildPortableManuscriptMetadata(
    records.manuscript as Parameters<typeof buildPortableManuscriptMetadata>[0],
  ),
  sections: records.sections,
  figures: records.figures,
  references: records.references,
  records,
});

// What the ZIP says about a paper that is stored here, without its images as
// files. An import compares with this, so a default the export fills in is not
// taken for a change.
export const describePaper = (
  records: PortablePaperRecords,
): PortableResearchPaperManifest =>
  buildPortableResearchPaperManifest(
    portableSourceFromRecords(records),
    {
      ...(records.journalTemplate as JournalStyle | undefined),
      ...parseManuscriptExportStyleOverrides(
        records.manuscript.exportStyleOverrides as string | undefined,
      ),
    },
    Object.fromEntries(
      COPIED_MATERIAL_FIELDS.map((fieldName) => [
        fieldName,
        records.manuscript[fieldName],
      ]),
    ),
  );

// The paper as stored, after a save point that a later import can compare
// with, and a function that adds the history to the ZIP if it is wanted.
export const preparePaperZipExport = async ({
  database,
  history,
  manuscriptId,
  includesComments,
}: {
  database: Dexie;
  history: PersistentResearchHistoryStore;
  manuscriptId: string;
  // They may be private, so they only go along when that was chosen.
  includesComments?: boolean;
}): Promise<{
  source: PortableManuscriptSource;
  addHistoryFiles: (files: PortableZipFiles) => Promise<void>;
  addReviewFiles: (files: PortableZipFiles) => Promise<void>;
}> => {
  await savePapersForExport({
    database,
    history,
    manuscriptIds: [manuscriptId],
    message: 'Exported as a portable research ZIP',
  });
  return {
    source: portableSourceFromRecords(
      await readPortablePaperRecords(database, history, manuscriptId, {
        includesComments,
      }),
    ),
    addReviewFiles: (files) => addReviewFiles(database, manuscriptId, files),
    addHistoryFiles: async (files) => {
      const pathByHash = new Map<ContentHash, string>();
      for (const [path, bytes] of Object.entries(files)) {
        pathByHash.set(await hashBytes(bytes), path);
      }
      const write = async (path: string, bytes: Uint8Array) => {
        files[path] = bytes;
      };
      await writeArchiveHistory({
        history,
        manuscriptIds: [manuscriptId],
        write,
        writeJson: (path, value) =>
          write(path, encodeArchiveText(formatArchiveJson(value))),
        pathByHash,
      });
    },
  };
};
