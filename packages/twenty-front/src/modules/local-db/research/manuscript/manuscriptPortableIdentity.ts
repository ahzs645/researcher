import { isDefined } from 'twenty-shared/utils';

import { type PortableResearchPaperManifest } from './manuscriptPortableManifest';

// What lets a later ZIP of a paper update that paper instead of adding it a
// second time. All of it is optional: a ZIP written by another tool, or by an
// earlier version of this app, has none and is matched by title and key.

type StoredRecord = Record<string, unknown> & { id: string };

// A save point without its content. Enough to see that two copies of a paper
// come from one version, also when the history itself was left out.
export type PortableSavePoint = {
  id: string;
  parentIds: string[];
  kind: string;
  createdAt: string;
};

export type PortableRecordIdentity = { id: string; createdAt?: string };

export type PortablePaperIdentity = {
  manuscript: PortableRecordIdentity;
  // By the `key` each entry has in this manifest.
  sections: Record<string, PortableRecordIdentity>;
  figures: Record<string, PortableRecordIdentity>;
  references: Record<string, PortableRecordIdentity>;
  // The save point that holds this version, then all the ones before it.
  headSavePointId?: string;
  savePoints: PortableSavePoint[];
};

export type PortableLinkedRecords = {
  // In full, so a paper formatted with the author's own journal, or a chart
  // plotted from a data set, still works where neither exists.
  journalTemplate?: StoredRecord;
  datasets?: StoredRecord[];
  // By name only. They are linked where the same record exists.
  project?: { id: string; name: string };
  leadAuthor?: { id: string; name: string };
  referenceProjectIds?: Record<string, string>;
};

// The paper as it is stored, next to the values the composer shows.
export type PortablePaperRecords = {
  manuscript: StoredRecord;
  sections: StoredRecord[];
  figures: StoredRecord[];
  references: StoredRecord[];
  // Only when the author chose to send them along.
  comments?: StoredRecord[];
  journalTemplate?: StoredRecord;
  datasets: StoredRecord[];
  project?: StoredRecord;
  leadAuthor?: StoredRecord;
  headSavePointId?: string;
  savePoints: PortableSavePoint[];
};

const MANUSCRIPT_DETAIL_FIELDS = [
  'notes',
  'progress',
  'targetDate',
  // The author's own settings, apart from the journal's. `exportStyle` is the
  // two combined, which is what a reader without the journal needs.
  'exportStyleOverrides',
] as const;
const PART_DETAIL_FIELDS = {
  sections: ['notes'],
  figures: ['notes', 'datasetId'],
  references: ['zoteroKey'],
} as const;

const FIELDS_NOT_CARRIED = [
  'updatedAt',
  'updatedBy',
  'createdBy',
  'deletedAt',
  'position',
  'workspaceId',
];

const pick = (record: StoredRecord, fieldNames: readonly string[]) =>
  Object.fromEntries(
    fieldNames.flatMap((fieldName) =>
      isDefined(record[fieldName]) ? [[fieldName, record[fieldName]]] : [],
    ),
  );

const identityOf = (record: StoredRecord): PortableRecordIdentity => ({
  id: record.id,
  ...(typeof record.createdAt === 'string'
    ? { createdAt: record.createdAt }
    : {}),
});

const linkedCopy = (record: StoredRecord): StoredRecord =>
  Object.fromEntries(
    Object.entries(record).filter(
      ([fieldName, value]) =>
        isDefined(value) && !FIELDS_NOT_CARRIED.includes(fieldName),
    ),
  ) as StoredRecord;

const nameOf = (record: StoredRecord) => ({
  id: record.id,
  name: typeof record.name === 'string' ? record.name : '',
});

// The manifest's parts are in the order of `records`, one for one.
export const withPortablePaperRecords = (
  manifest: PortableResearchPaperManifest,
  records: PortablePaperRecords,
): PortableResearchPaperManifest => {
  const partsWithDetails = <TPart extends { key: string }>(
    parts: TPart[],
    stored: StoredRecord[],
    fieldNames: readonly string[],
  ): TPart[] =>
    parts.map((part, index) => ({
      ...part,
      ...pick(stored[index], fieldNames),
    }));
  const identitiesOf = (
    parts: Array<{ key: string }>,
    stored: StoredRecord[],
  ): Record<string, PortableRecordIdentity> =>
    Object.fromEntries(
      parts.map(({ key }, index) => [key, identityOf(stored[index])]),
    );
  const referenceProjectIds = Object.fromEntries(
    manifest.references.flatMap(({ key }, index) => {
      const projectId = records.references[index].projectId;
      return typeof projectId === 'string' ? [[key, projectId]] : [];
    }),
  );
  return {
    ...manifest,
    ...(records.comments === undefined
      ? {}
      : { comments: records.comments.map(linkedCopy) }),
    metadata: {
      ...manifest.metadata,
      ...pick(records.manuscript, MANUSCRIPT_DETAIL_FIELDS),
    },
    sections: partsWithDetails(
      manifest.sections,
      records.sections,
      PART_DETAIL_FIELDS.sections,
    ),
    figures: partsWithDetails(
      manifest.figures,
      records.figures,
      PART_DETAIL_FIELDS.figures,
    ),
    references: partsWithDetails(
      manifest.references,
      records.references,
      PART_DETAIL_FIELDS.references,
    ),
    identity: {
      manuscript: identityOf(records.manuscript),
      sections: identitiesOf(manifest.sections, records.sections),
      figures: identitiesOf(manifest.figures, records.figures),
      references: identitiesOf(manifest.references, records.references),
      ...(isDefined(records.headSavePointId)
        ? { headSavePointId: records.headSavePointId }
        : {}),
      savePoints: records.savePoints,
    },
    linkedRecords: {
      ...(isDefined(records.journalTemplate)
        ? { journalTemplate: linkedCopy(records.journalTemplate) }
        : {}),
      ...(records.datasets.length > 0
        ? { datasets: records.datasets.map(linkedCopy) }
        : {}),
      ...(isDefined(records.project)
        ? { project: nameOf(records.project) }
        : {}),
      ...(isDefined(records.leadAuthor)
        ? { leadAuthor: nameOf(records.leadAuthor) }
        : {}),
      ...(Object.keys(referenceProjectIds).length > 0
        ? { referenceProjectIds }
        : {}),
    },
  };
};
