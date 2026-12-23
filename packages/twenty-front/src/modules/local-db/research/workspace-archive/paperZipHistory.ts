import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import {
  canonicalJson,
  hashText,
} from '@/local-db/research/history/researchHistoryHash';
import { joinRecord } from '@/local-db/research/history/researchHistoryObjects';
import {
  DATASET_OBJECT_NAME,
  JOURNAL_TEMPLATE_OBJECT_NAME,
  type PaperRecords,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  buildSavePointContent,
  haveSameRecords,
} from '@/local-db/research/history/researchHistorySavePoints';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import {
  type ContentHash,
  type RemovedSavePoint,
  RESEARCH_HISTORY_FORMAT,
  RESEARCH_HISTORY_VERSION,
  type SavePoint,
  type SavePointRecords,
  type StoredObject,
} from '@/local-db/research/history/researchHistoryTypes';
import { type PortablePaperRecords } from '@/local-db/research/manuscript/manuscriptPortableIdentity';

import {
  EMPTY_INCOMING_HISTORY,
  type IncomingHistory,
} from './incomingWorkspace';
import {
  PAPER_PART_OBJECTS,
  PAPER_PARTS,
  type PaperPart,
} from './paperZipFields';
import {
  type LocalPaperParts,
  matchPaperParts,
  type PaperZipMatches,
  readLocalPaperParts,
} from './paperZipMatch';
import { type PaperZip } from './paperZipRead';
import {
  buildSavePointGraph,
  listLineage,
  type SavePointGraph,
} from './sharedSavePoint';
import { WorkspaceArchiveError } from './workspaceArchiveFormat';

// Marks the save point that holds a ZIP as it arrived. The next ZIP from the
// same place is compared with it, so only what changed in between is a change.
// Where it came from matters: a ZIP made here holds the edits made here, and a
// build script that never saw them did not take them out.
const receivedPrefix = (
  { manifest: { identity } }: PaperZip,
  manuscriptId: string,
): string => {
  if (identity === undefined) return 'Received “';
  return identity.manuscript.id === manuscriptId
    ? 'Received back “'
    : `Received from paper ${identity.manuscript.id.slice(0, 8)} “`;
};

const MAXIMUM_SAVE_POINTS = 20_000;
const CONTENT_HASH = /^[0-9a-f]{64}$/;
const SAVE_POINT_KINDS: ReadonlySet<string> = new Set<SavePoint['kind']>([
  'MANUAL',
  'EXPORT',
  'BEFORE_IMPORT',
  'AFTER_IMPORT',
  'BEFORE_RESTORE',
  'AFTER_RESTORE',
  'BEFORE_DATA_CHANGE',
]);

// The save points a ZIP names without holding them. They join the history as
// removed ones: known to have existed, with nothing to go back to.
const namedSavePoints = (
  { manifest, history }: PaperZip,
  manuscriptId: string,
): RemovedSavePoint[] => {
  const named = manifest.identity?.savePoints ?? [];
  const kept = new Set(history.savePoints.map(({ id }) => id));
  const names = new Set(Array.isArray(named) ? named.map(({ id }) => id) : []);
  const isUsable =
    Array.isArray(named) &&
    named.length <= MAXIMUM_SAVE_POINTS &&
    named.every(
      ({ id, parentIds, kind, createdAt }) =>
        CONTENT_HASH.test(id) &&
        Array.isArray(parentIds) &&
        parentIds.every((parentId) => names.has(parentId)) &&
        SAVE_POINT_KINDS.has(kind) &&
        !Number.isNaN(Date.parse(createdAt)),
    );
  if (!isUsable) {
    throw new WorkspaceArchiveError(
      'The list of save points in this ZIP is damaged. Nothing was imported.',
    );
  }
  return named
    .filter(({ id }) => !kept.has(id))
    .map(({ id, parentIds, kind, createdAt }) => ({
      id,
      manuscriptId,
      parentIds,
      kind: kind as SavePoint['kind'],
      createdAt,
      removedAt: createdAt,
    }));
};

const readGraph = async (
  zip: PaperZip,
  manuscriptId: string,
  history: PersistentResearchHistoryStore,
): Promise<SavePointGraph> =>
  buildSavePointGraph(
    [
      ...zip.history.savePoints,
      ...(await history.listSavePoints(manuscriptId)),
    ],
    [
      ...namedSavePoints(zip, manuscriptId),
      ...(await history.listRemovedSavePoints(manuscriptId)),
    ],
  );

const newestOf = (
  graph: SavePointGraph,
  head: ContentHash | undefined,
  isWanted: (savePoint: SavePoint) => boolean = () => true,
): SavePoint | undefined =>
  [...listLineage(graph, head)]
    .flatMap((id) => graph.kept.get(id) ?? [])
    .filter(isWanted)
    .sort((first, second) => (first.createdAt < second.createdAt ? 1 : -1))[0];

// The save point the ZIP says it was made from, if this is a known one.
const knownHead = (
  zip: PaperZip,
  graph: SavePointGraph,
): ContentHash | undefined => {
  const head = zip.manifest.identity?.headSavePointId;
  return head !== undefined && (graph.kept.has(head) || graph.removed.has(head))
    ? head
    : undefined;
};

const findLastReceived = async (
  zip: PaperZip,
  manuscriptId: string,
  history: PersistentResearchHistoryStore,
): Promise<SavePoint | undefined> =>
  newestOf(
    buildSavePointGraph(
      await history.listSavePoints(manuscriptId),
      await history.listRemovedSavePoints(manuscriptId),
    ),
    await history.getHead(manuscriptId),
    ({ kind, message }) =>
      kind === 'AFTER_IMPORT' &&
      message.startsWith(receivedPrefix(zip, manuscriptId)),
  );

// Matches a ZIP without ids to the last one first: its titles and keys are the
// ones it had then, whatever they were changed to here. That also finds parts
// that were deleted here since, so they are not added again.
export const matchPaperZip = async ({
  zip,
  manuscriptId,
  database,
  history,
}: {
  zip: PaperZip;
  manuscriptId: string;
  database: Dexie;
  history: PersistentResearchHistoryStore;
}): Promise<{ matches: PaperZipMatches; local: LocalPaperParts }> => {
  const local = await readLocalPaperParts(database, manuscriptId);
  const received = await findLastReceived(zip, manuscriptId, history);
  const earlier: LocalPaperParts = {
    sections: [],
    figures: [],
    references: [],
  };
  for (const part of PAPER_PARTS) {
    const hashes = received?.records[PAPER_PART_OBJECTS[part]] ?? {};
    for (const hash of Object.values(hashes)) {
      earlier[part].push(await joinRecord(hash, history.getObject));
    }
  }
  const matches = matchPaperParts(zip.manifest, earlier);
  for (const part of PAPER_PARTS) {
    const used = new Set(Object.values(matches[part]));
    const rest = matchPaperParts(
      {
        sections: [],
        figures: [],
        references: [],
        [part]: (zip.manifest[part] as Array<{ key: string }>).filter(
          ({ key }) => matches[part][key] === null,
        ),
      },
      {
        sections: [],
        figures: [],
        references: [],
        [part]: local[part].filter(({ id }) => !used.has(id)),
      },
    );
    Object.assign(matches[part], rest[part]);
  }
  return { matches, local };
};

// The version a ZIP was made from: named by the ZIP, or else what the last ZIP
// from the same place held.
const findBaseSavePoint = async (
  zip: PaperZip,
  isSamePaper: boolean,
  manuscriptId: string,
  history: PersistentResearchHistoryStore,
): Promise<SavePoint | undefined> =>
  isSamePaper
    ? newestOf(
        await readGraph(zip, manuscriptId, history),
        zip.manifest.identity?.headSavePointId,
      )
    : findLastReceived(zip, manuscriptId, history);

export const readBasePaper = async ({
  zip,
  isSamePaper,
  manuscriptId,
  partIds,
  database,
  history,
}: {
  zip: PaperZip;
  isSamePaper: boolean;
  manuscriptId: string;
  partIds: Record<PaperPart, string[]>;
  database: Dexie;
  history: PersistentResearchHistoryStore;
}): Promise<PortablePaperRecords | undefined> => {
  const savePoint = await findBaseSavePoint(
    zip,
    isSamePaper,
    manuscriptId,
    history,
  );
  const getObject = async (
    hash: ContentHash,
  ): Promise<StoredObject | undefined> =>
    (await history.getObject(hash)) ??
    (zip.history.objectHashes.includes(hash)
      ? zip.history.getObject(hash)
      : undefined);
  const read = async (
    objectName: string,
    id: string,
  ): Promise<DataSourceRecord | undefined> => {
    const hash = savePoint?.records[objectName]?.[id];
    return hash === undefined
      ? database.table(objectName).get(id)
      : joinRecord(hash, getObject);
  };
  const readAll = async (
    objectName: string,
    ids: string[],
  ): Promise<DataSourceRecord[]> => {
    const records: DataSourceRecord[] = [];
    for (const id of ids) {
      const record = await read(objectName, id);
      if (record !== undefined) records.push(record);
    }
    return records;
  };

  const manuscript = await read('manuscript', manuscriptId);
  if (manuscript === undefined) return undefined;
  const journalId = manuscript.targetJournalId;
  return {
    manuscript,
    sections: await readAll(PAPER_PART_OBJECTS.sections, partIds.sections),
    figures: await readAll(PAPER_PART_OBJECTS.figures, partIds.figures),
    references: await readAll(
      PAPER_PART_OBJECTS.references,
      partIds.references,
    ),
    journalTemplate:
      typeof journalId === 'string'
        ? await read(JOURNAL_TEMPLATE_OBJECT_NAME, journalId)
        : undefined,
    datasets: [],
    savePoints: [],
  };
};

// The records a paper shares with others, which say nothing about the paper.
const withoutShared = ({
  [JOURNAL_TEMPLATE_OBJECT_NAME]: _journal,
  [DATASET_OBJECT_NAME]: _datasets,
  ...records
}: SavePointRecords): SavePointRecords => records;

// The history an import adds: what the ZIP brought, and a save point for the
// version in it when no known one holds exactly that.
export const buildPaperZipHistory = async ({
  zip,
  isSamePaper,
  manuscriptId,
  paperRecords,
  sourceName,
  history,
  now,
}: {
  zip: PaperZip;
  isSamePaper: boolean;
  manuscriptId: string;
  paperRecords: PaperRecords;
  sourceName: string;
  history: PersistentResearchHistoryStore;
  now: () => Date;
}): Promise<IncomingHistory> => {
  const brought = isSamePaper ? zip.history : EMPTY_INCOMING_HISTORY;
  const removedSavePoints = isSamePaper
    ? [
        ...brought.removedSavePoints,
        ...namedSavePoints(zip, manuscriptId).filter(
          ({ id }) =>
            !brought.removedSavePoints.some((removed) => removed.id === id),
        ),
      ]
    : [];
  const base = await findBaseSavePoint(zip, isSamePaper, manuscriptId, history);
  const headId = isSamePaper
    ? knownHead(zip, await readGraph(zip, manuscriptId, history))
    : base?.id;
  const { records, objects } = await buildSavePointContent(paperRecords);
  if (
    base !== undefined &&
    base.id === headId &&
    haveSameRecords(withoutShared(base.records), withoutShared(records))
  ) {
    return {
      ...brought,
      removedSavePoints,
      heads: { [manuscriptId]: base.id },
    };
  }

  const parentTimes = [
    ...brought.savePoints,
    ...removedSavePoints,
    ...(base === undefined ? [] : [base]),
  ].map(({ createdAt }) => Date.parse(createdAt) + 1);
  const unsigned: Omit<SavePoint, 'id'> = {
    format: RESEARCH_HISTORY_FORMAT,
    schemaVersion: RESEARCH_HISTORY_VERSION,
    manuscriptId,
    parentIds: headId === undefined ? [] : [headId],
    kind: 'AFTER_IMPORT',
    message: `${receivedPrefix(zip, manuscriptId)}${sourceName}”`,
    createdAt: new Date(
      parentTimes.reduce(
        (latest, time) => Math.max(latest, time),
        now().getTime(),
      ),
    ).toISOString(),
    records,
  };
  const received: SavePoint = {
    ...unsigned,
    id: await hashText(canonicalJson(unsigned)),
  };
  const receivedObjects = new Map(
    objects.map((storedObject) => [storedObject.hash, storedObject]),
  );
  return {
    heads: { [manuscriptId]: received.id },
    savePoints: [...brought.savePoints, received],
    removedSavePoints,
    objectHashes: [
      ...new Set([...brought.objectHashes, ...receivedObjects.keys()]),
    ],
    getObject: async (hash) =>
      receivedObjects.get(hash) ?? brought.getObject(hash),
  };
};
