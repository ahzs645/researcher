import type Dexie from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import { type PortableResearchPaperManifest } from '@/local-db/research/manuscript/manuscriptPortableManifest';

import { PAPER_PART_OBJECTS, type PaperPart } from './paperZipFields';

// Finds which records a ZIP without ids is talking about. The author confirms
// the result, so an unsure guess is left open instead of made.

export type PaperZipMatches = Record<
  PaperPart,
  // Entry key in the ZIP to record id here, or null for a new record.
  Record<string, string | null>
>;

export type LocalPaperParts = Record<PaperPart, DataSourceRecord[]>;

const comparable = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
    : '';

type Entry = { key: string } & Record<string, unknown>;
type MatchBy = (value: Entry | DataSourceRecord) => string;

// Tried in this order. A value that two records share proves nothing.
const MATCHES_BY: Record<PaperPart, MatchBy[]> = {
  sections: [
    ({ name, placement }) =>
      comparable(name) && `${comparable(name)}|${String(placement ?? 'MAIN')}`,
    ({ name }) => comparable(name),
    ({ sectionType, placement }) =>
      typeof sectionType === 'string' && sectionType !== 'OTHER'
        ? `${sectionType}|${String(placement ?? 'MAIN')}`
        : '',
  ],
  figures: [
    ({ refKey }) => (typeof refKey === 'string' ? refKey.trim() : ''),
    ({ name }) => comparable(name),
  ],
  references: [
    ({ citationKey }) =>
      typeof citationKey === 'string' ? citationKey.trim() : '',
    ({ doi }) => comparable(doi),
    ({ name }) => comparable(name),
  ],
};

const matchPart = (
  part: PaperPart,
  entries: Entry[],
  records: DataSourceRecord[],
): Record<string, string | null> => {
  const matches: Record<string, string | null> = {};
  const openRecords = new Map(records.map((record) => [record.id, record]));
  for (const matchBy of MATCHES_BY[part]) {
    const openEntries = entries.filter(({ key }) => !matches[key]);
    const byValue = new Map<string, { entries: Entry[]; ids: string[] }>();
    const groupFor = (value: string) => {
      const group = byValue.get(value) ?? { entries: [], ids: [] };
      byValue.set(value, group);
      return group;
    };
    for (const entry of openEntries) {
      const value = matchBy(entry);
      if (value !== '') groupFor(value).entries.push(entry);
    }
    for (const record of openRecords.values()) {
      const value = matchBy(record);
      if (value !== '') groupFor(value).ids.push(record.id);
    }
    for (const group of byValue.values()) {
      if (group.entries.length !== 1 || group.ids.length !== 1) continue;
      matches[group.entries[0].key] = group.ids[0];
      openRecords.delete(group.ids[0]);
    }
  }
  return Object.fromEntries(
    entries.map(({ key }) => [key, matches[key] ?? null]),
  );
};

export const matchPaperParts = (
  manifest: Pick<PortableResearchPaperManifest, PaperPart>,
  local: LocalPaperParts,
): PaperZipMatches => ({
  sections: matchPart('sections', manifest.sections, local.sections),
  figures: matchPart('figures', manifest.figures, local.figures),
  references: matchPart('references', manifest.references, local.references),
});

export const readLocalPaperParts = async (
  database: Dexie,
  manuscriptId: string,
): Promise<LocalPaperParts> => {
  const read = async (part: PaperPart): Promise<DataSourceRecord[]> =>
    (
      await database
        .table(PAPER_PART_OBJECTS[part])
        .where('manuscriptId')
        .equals(manuscriptId)
        .toArray()
    ).filter(isLiveRecord);
  return {
    sections: await read('sections'),
    figures: await read('figures'),
    references: await read('references'),
  };
};

// The paper here that a ZIP most likely continues, if there is one.
export const findPaperToUpdate = (
  manifest: PortableResearchPaperManifest,
  papers: DataSourceRecord[],
  openManuscriptId?: string,
): string | undefined => {
  const live = papers.filter(isLiveRecord);
  const identityId = manifest.identity?.manuscript.id;
  const byIdentity = live.find(({ id }) => id === identityId);
  const byTitle = live.filter(
    ({ name }) =>
      comparable(name) !== '' &&
      comparable(name) === comparable(manifest.metadata.title),
  );
  return (
    byIdentity?.id ??
    openManuscriptId ??
    (byTitle.length === 1 ? byTitle[0].id : undefined)
  );
};
