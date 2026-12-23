import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { canonicalJson } from '@/local-db/research/history/researchHistoryHash';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  FIELDS_OUTSIDE_HISTORY,
  splitRecord,
} from '@/local-db/research/history/researchHistoryObjects';
import { type PersistentResearchHistoryStore } from '@/local-db/research/history/researchHistoryStore';
import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';
import { paperDatasetIds } from '@/local-db/research/linked-data/paperDatasetIds';
import { serializeManuscriptExportStyleOverrides } from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import { type PortableRecordIdentity } from '@/local-db/research/manuscript/manuscriptPortableIdentity';
import {
  dropChartPreviews,
  isChartWithPreview,
} from '@/local-db/research/manuscript/manuscriptChartPreview';
import { portableImageSource } from '@/local-db/research/manuscript/manuscriptPortableImport';
import { serializeManuscriptTitlePageExtraLines } from '@/local-db/research/manuscript/manuscriptTitlePage';
import { COMMENT_OBJECT_NAME } from '@/local-db/research/word-review/comments/commentFields';
import { incomingComments } from '@/local-db/research/word-review/comments/incomingComments';

import {
  type IncomingRecord,
  type IncomingRecords,
  type IncomingWorkspace,
} from './incomingWorkspace';
import { describePaper } from './paperZipExport';
import {
  checkedFieldValue,
  COPIED_MATERIAL_FIELDS,
  COPIED_METADATA_FIELDS,
  COPIED_PART_FIELDS,
  PAPER_PART_OBJECTS,
  PAPER_PARTS,
  type PaperPart,
} from './paperZipFields';
import { buildPaperZipHistory, readBasePaper } from './paperZipHistory';
import { type PaperZipMatches } from './paperZipMatch';
import { type PaperZip } from './paperZipRead';
import { incomingReviewRecords } from './paperZipReviews';
import { WorkspaceArchiveError } from './workspaceArchiveFormat';

export type PaperZipTarget =
  | { kind: 'UPDATE'; manuscriptId: string; matches: PaperZipMatches }
  | { kind: 'NEW' };

type PartEntry = {
  key: string;
  imageSource?: unknown;
  imageUrl?: unknown;
  diagramSource?: unknown;
} & Record<string, unknown>;

const isEqualValue = (first: unknown, second: unknown): boolean =>
  canonicalJson(first === '' ? null : (first ?? null)) ===
  canonicalJson(second === '' ? null : (second ?? null));

const uniqueIds = (
  ids: Record<string, PortableRecordIdentity>,
): Record<string, PortableRecordIdentity> => {
  const all = Object.values(ids).map(({ id }) => id);
  if (new Set(all).size !== all.length) {
    throw new WorkspaceArchiveError(
      'Two parts of this paper are matched to the same part here. Nothing was imported.',
    );
  }
  return ids;
};

const decideIds = async ({
  zip,
  target,
  database,
  createId,
}: {
  zip: PaperZip;
  target: PaperZipTarget;
  database: Dexie;
  createId: () => string;
}) => {
  const { identity } = zip.manifest;
  const isHere =
    identity !== undefined &&
    (await database.table('manuscript').get(identity.manuscript.id)) !==
      undefined;
  // Same paper, or one this workspace has never seen: its ids stay its own.
  const keepsIdentity =
    identity !== undefined &&
    (target.kind === 'UPDATE'
      ? identity.manuscript.id === target.manuscriptId
      : !isHere);
  const partIds = Object.fromEntries(
    PAPER_PARTS.map((part) => [
      part,
      uniqueIds(
        Object.fromEntries(
          (zip.manifest[part] as PartEntry[]).map(({ key }) => [
            key,
            (keepsIdentity ? identity[part]?.[key] : undefined) ?? {
              id:
                (target.kind === 'UPDATE' && !keepsIdentity
                  ? target.matches[part][key]
                  : null) ?? createId(),
            },
          ]),
        ),
      ),
    ]),
  ) as Record<PaperPart, Record<string, PortableRecordIdentity>>;
  return {
    keepsIdentity,
    manuscript: keepsIdentity
      ? identity.manuscript
      : { id: target.kind === 'UPDATE' ? target.manuscriptId : createId() },
    partIds,
  };
};

// Turns one paper's ZIP into what the workspace import works from, so both
// follow the same rules. Fields the ZIP does not carry keep the value they had
// in the version it was made from, which is why that version is looked up.
export const buildIncomingPaper = async ({
  zip,
  target,
  sourceName,
  database,
  history,
  now = () => new Date(),
  createId = () => crypto.randomUUID(),
}: {
  zip: PaperZip;
  target: PaperZipTarget;
  sourceName: string;
  database: Dexie;
  history: PersistentResearchHistoryStore;
  now?: () => Date;
  createId?: () => string;
}): Promise<IncomingWorkspace> => {
  const { manifest } = zip;
  const importedAt = now().toISOString();
  const ids = await decideIds({ zip, target, database, createId });
  const manuscriptId = ids.manuscript.id;
  // Without ids there is no telling "left empty" from "not mentioned".
  const saysWhatIsEmpty = manifest.identity !== undefined;
  const base = await readBasePaper({
    zip,
    isSamePaper: ids.keepsIdentity,
    manuscriptId,
    partIds: Object.fromEntries(
      PAPER_PARTS.map((part) => [
        part,
        Object.values(ids.partIds[part]).map(({ id }) => id),
      ]),
    ) as Record<PaperPart, string[]>,
    database,
    history,
  });
  const described = base === undefined ? undefined : describePaper(base);

  const liveIds = async (objectName: string, wanted: unknown) => {
    if (typeof wanted !== 'string') return undefined;
    const record = await database.table(objectName).get(wanted);
    return record !== undefined && typeof record.deletedAt !== 'string'
      ? wanted
      : undefined;
  };

  const overlay = (
    objectName: string,
    record: DataSourceRecord,
    fieldNames: readonly string[],
    values: Record<string, unknown>,
    before: Record<string, unknown> | undefined,
  ) => {
    for (const fieldName of fieldNames) {
      const value = checkedFieldValue(objectName, fieldName, values[fieldName]);
      if (value === undefined && (!saysWhatIsEmpty || before === undefined)) {
        continue;
      }
      if (before !== undefined && isEqualValue(value, before[fieldName])) {
        continue;
      }
      record[fieldName] = value ?? null;
    }
  };
  const startRecord = (
    baseRecord: DataSourceRecord | undefined,
    { id, createdAt }: PortableRecordIdentity,
  ): DataSourceRecord =>
    baseRecord === undefined
      ? { id, createdAt: createdAt ?? importedAt }
      : { ...baseRecord };

  // Records a paper only links to. The author's own journal and data travel
  // along; whatever is already here stays as it is, or is asked about.
  const linked = manifest.linkedRecords ?? {};
  const incomingRecords = new Map<string, DataSourceRecord[]>();
  const journal = linked.journalTemplate;
  const localJournal =
    journal === undefined
      ? undefined
      : await database.table('journalTemplate').get(journal.id);
  if (journal !== undefined && localJournal === undefined) {
    incomingRecords.set('journalTemplate', [
      { createdAt: importedAt, ...journal },
    ]);
  }
  if (linked.datasets !== undefined) {
    incomingRecords.set(
      'dataset',
      linked.datasets.map((dataset) => ({ createdAt: importedAt, ...dataset })),
    );
  }
  const knownDatasetIds = new Set(linked.datasets?.map(({ id }) => id));

  const manuscript = startRecord(base?.manuscript, ids.manuscript);
  overlay(
    'manuscript',
    manuscript,
    COPIED_METADATA_FIELDS,
    manifest.metadata,
    described?.metadata,
  );
  overlay(
    'manuscript',
    manuscript,
    COPIED_MATERIAL_FIELDS,
    manifest.submissionMaterials,
    described?.submissionMaterials,
  );
  if (manifest.metadata.title !== described?.metadata.title) {
    manuscript.name = manifest.metadata.title;
  }
  const { titlePageExtraLines } = manifest.metadata;
  if (
    (titlePageExtraLines !== undefined || saysWhatIsEmpty) &&
    !isEqualValue(titlePageExtraLines, described?.metadata.titlePageExtraLines)
  ) {
    manuscript.titlePageExtraLines =
      titlePageExtraLines === undefined
        ? null
        : serializeManuscriptTitlePageExtraLines(titlePageExtraLines);
  }
  if (saysWhatIsEmpty) {
    overlay(
      'manuscript',
      manuscript,
      ['exportStyleOverrides'],
      manifest.metadata,
      described?.metadata,
    );
    if (!isEqualValue(journal?.id, base?.journalTemplate?.id)) {
      manuscript.targetJournalId = journal?.id ?? null;
    }
  } else {
    // Only the journal and the author's settings combined are known. Without
    // any, the settings this paper has are left alone.
    const style = serializeManuscriptExportStyleOverrides(manifest.exportStyle);
    const styleBefore =
      described === undefined
        ? undefined
        : serializeManuscriptExportStyleOverrides(described.exportStyle);
    if (style !== '{}' && style !== styleBefore) {
      manuscript.exportStyleOverrides = style;
    }
  }
  for (const [fieldName, objectName, wanted] of [
    ['projectId', 'project', linked.project?.id],
    ['leadAuthorId', 'researcher', linked.leadAuthor?.id],
  ] as const) {
    const id = await liveIds(objectName, wanted);
    if (id !== undefined) manuscript[fieldName] = id;
    else if (saysWhatIsEmpty && wanted === undefined && base !== undefined) {
      if (typeof manuscript[fieldName] === 'string')
        manuscript[fieldName] = null;
    }
  }

  const partRecords = { sections: [], figures: [], references: [] } as Record<
    PaperPart,
    DataSourceRecord[]
  >;
  for (const part of PAPER_PARTS) {
    const objectName = PAPER_PART_OBJECTS[part];
    const baseById = new Map(base?.[part].map((record) => [record.id, record]));
    const describedEntries = (base?.[part] ?? []).map((record, index) => ({
      ...(described?.[part][index] as PartEntry),
      // The ZIP keeps an image as a file, but it is compared as it is stored.
      imageUrl: record.imageUrl,
    }));
    // The preview of a chart was left out of the ZIP when it was read. A paper
    // imported before that was done still has it, which is no difference.
    const { figures: comparableEntries } =
      part === 'figures'
        ? await dropChartPreviews(describedEntries)
        : { figures: describedEntries };
    const describedById = new Map<string, PartEntry>(
      (base?.[part] ?? []).map((record, index) => [
        record.id,
        comparableEntries[index],
      ]),
    );
    // Other tools may not say how an image came to be, so both sides are read
    // the same way before they are compared.
    const withImageSource = <TEntry extends PartEntry | undefined>(
      entry: TEntry,
    ): TEntry =>
      part === 'figures' && !saysWhatIsEmpty && entry !== undefined
        ? { ...entry, imageSource: portableImageSource(entry) }
        : entry;
    for (const entry of manifest[part] as PartEntry[]) {
      const identity = ids.partIds[part][entry.key];
      const record = startRecord(baseById.get(identity.id), identity);
      if (record.manuscriptId !== manuscriptId) {
        record.manuscriptId = manuscriptId;
      }
      overlay(
        objectName,
        record,
        COPIED_PART_FIELDS[part],
        withImageSource(entry),
        withImageSource(describedById.get(identity.id)),
      );
      if (part === 'figures') {
        // A picture of what was there before would now show something else.
        const before = baseById.get(identity.id);
        if (
          isChartWithPreview(record) &&
          !isEqualValue(entry.imageUrl, record.imageUrl) &&
          (!isEqualValue(record.diagramSource, before?.diagramSource) ||
            !isEqualValue(record.imageSource, before?.imageSource))
        ) {
          record.imageUrl = '';
        }
        const sectionId =
          typeof entry.sectionKey === 'string'
            ? ids.partIds.sections[entry.sectionKey]?.id
            : undefined;
        if (!isEqualValue(sectionId, record.sectionId)) {
          record.sectionId = sectionId ?? null;
        }
        if (
          typeof record.datasetId === 'string' &&
          !knownDatasetIds.has(record.datasetId) &&
          (await liveIds('dataset', record.datasetId)) === undefined
        ) {
          record.datasetId = null;
        }
      }
      if (part === 'references') {
        const projectId = await liveIds(
          'project',
          linked.referenceProjectIds?.[entry.key],
        );
        if (projectId !== undefined) record.projectId = projectId;
      }
      partRecords[part].push(record);
    }
  }
  incomingRecords.set('manuscript', [manuscript]);
  for (const part of PAPER_PARTS) {
    incomingRecords.set(PAPER_PART_OBJECTS[part], partRecords[part]);
  }
  if (zip.reviews !== null) {
    for (const [objectName, reviewRecords] of incomingReviewRecords(
      zip.reviews,
      manuscriptId,
      ids.keepsIdentity,
      createId,
    )) {
      incomingRecords.set(objectName, reviewRecords);
    }
  }

  const paperDatasets: DataSourceRecord[] = [];
  for (const id of paperDatasetIds(manuscript, partRecords.figures)) {
    const dataset =
      incomingRecords.get('dataset')?.find((record) => record.id === id) ??
      (await database.table('dataset').get(id));
    if (isLiveRecord(dataset)) paperDatasets.push(dataset);
  }

  if (manifest.comments !== undefined) {
    incomingRecords.set(
      COMMENT_OBJECT_NAME,
      incomingComments({
        comments: manifest.comments,
        manuscriptId,
        importedAt,
        // Known as long as the paper keeps its ids; matched by key otherwise.
        newIds: ids.keepsIdentity
          ? undefined
          : new Map([
              ...(manifest.identity === undefined
                ? []
                : [
                    [manifest.identity.manuscript.id, manuscriptId] as const,
                    ...PAPER_PARTS.flatMap((part) =>
                      Object.entries(manifest.identity?.[part] ?? {}).flatMap(
                        ([key, { id }]) => {
                          const newId = ids.partIds[part][key]?.id;
                          return newId === undefined
                            ? []
                            : [[id, newId] as const];
                        },
                      ),
                    ),
                  ]),
              ...manifest.comments.map(({ id }) => [id, createId()] as const),
            ]),
      }),
    );
  }

  const assets = new Map<ContentHash, Uint8Array>();
  const records: IncomingRecords = new Map();
  for (const [objectName, objectRecords] of incomingRecords) {
    const byId = new Map<string, IncomingRecord>();
    for (const [index, record] of objectRecords.entries()) {
      const { hash, objects } = await splitRecord(record);
      let storedForm: IncomingRecord['storedForm'] | undefined;
      for (const storedObject of objects) {
        if (storedObject.kind === 'RECORD') {
          storedForm = JSON.parse(storedObject.json);
        } else assets.set(storedObject.hash, storedObject.bytes);
      }
      if (storedForm === undefined) continue;
      const current = await database.table(objectName).get(record.id);
      const details = Object.fromEntries(
        FIELDS_OUTSIDE_HISTORY.flatMap((fieldName) =>
          current?.[fieldName] === undefined
            ? []
            : [[fieldName, current[fieldName]]],
        ),
      );
      byId.set(record.id, {
        hash,
        isDeleted: false,
        storedForm,
        details: {
          position: index,
          ...details,
          updatedAt: importedAt,
          deletedAt: null,
        },
      });
    }
    records.set(objectName, byId);
  }

  return {
    scope: 'PAPER',
    title: manifest.metadata.title,
    records,
    recordVersions: {},
    ...(manifest.comments === undefined
      ? { leftOutObjects: [COMMENT_OBJECT_NAME] }
      : {}),
    history: await buildPaperZipHistory({
      zip,
      isSamePaper: ids.keepsIdentity,
      manuscriptId,
      paperRecords: {
        manuscript: [manuscript],
        manuscriptSection: partRecords.sections,
        figure: partRecords.figures,
        reference: partRecords.references,
        dataset: paperDatasets,
        ...(manifest.comments === undefined
          ? {}
          : {
              [COMMENT_OBJECT_NAME]:
                incomingRecords.get(COMMENT_OBJECT_NAME) ?? [],
            }),
        ...(typeof manuscript.targetJournalId === 'string'
          ? {
              journalTemplate: [
                localJournal ??
                  incomingRecords.get('journalTemplate')?.[0] ??
                  (await database
                    .table('journalTemplate')
                    .get(manuscript.targetJournalId)),
              ].filter((record) => record !== undefined),
            }
          : {}),
      },
      sourceName,
      history,
      now,
    }),
    readAsset: async (hash) => {
      const bytes = assets.get(hash);
      if (bytes === undefined) {
        throw new WorkspaceArchiveError(
          'An image is missing from this ZIP. Nothing was imported.',
        );
      }
      return bytes;
    },
  };
};
