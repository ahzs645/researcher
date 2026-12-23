import { strToU8, zip, zipSync, type Zippable } from 'fflate';

import { slugifyTitle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { buildPortableManuscriptMetadata } from '@/local-db/research/manuscript/manuscriptPortableMetadata';
import { addPortableResearchPaperFiles } from '@/local-db/research/manuscript/manuscriptPortableZip';
import { type SubmissionMaterials } from '@/local-db/research/manuscript/manuscriptSubmission';
import {
  type JournalStyle,
  type FigureLike,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';
import {
  readStoredTables,
  type StoredTables,
} from '@/local-db/twenty-local/readBridgeDatabase';

const READ_ME = `A copy of a Researcher workspace.

papers/            One portable research ZIP for each paper. To bring a paper
                   back, open Compose and choose "Import as new manuscript".
all-records.json   Every record as it was stored, deleted ones included. The
                   app does not read this file; it is here so that nothing is
                   missing.

Save points are not in this copy.
`;

const livePartsOf = <TPart>(
  tables: StoredTables,
  tableName: string,
  manuscriptId: unknown,
): TPart[] =>
  (tables[tableName] ?? []).filter(
    (record) =>
      record.manuscriptId === manuscriptId &&
      (record.deletedAt === null || record.deletedAt === undefined),
  ) as TPart[];

// Papers can share a title, so a number keeps the later ones apart.
const claimPath = (files: Zippable, title: string): string => {
  const base = `papers/${slugifyTitle(title)}`;
  let path = `${base}.zip`;
  for (let suffix = 2; files[path] !== undefined; suffix += 1) {
    path = `${base}-${suffix}.zip`;
  }
  return path;
};

const addPaper = (
  files: Zippable,
  tables: StoredTables,
  manuscript: StoredTables[string][number],
) => {
  // Tables hold what the composer wrote, under the same field names.
  const metadata = buildPortableManuscriptMetadata(
    manuscript as Parameters<typeof buildPortableManuscriptMetadata>[0],
  );
  const style = (tables.journalTemplate ?? []).find(
    ({ id }) => id === manuscript.targetJournalId,
  );
  const paperFiles: Record<string, Uint8Array> = {};
  addPortableResearchPaperFiles(
    paperFiles,
    {
      manuscript: metadata,
      sections: livePartsOf<SectionLike>(
        tables,
        'manuscriptSection',
        manuscript.id,
      ),
      figures: livePartsOf<FigureLike>(tables, 'figure', manuscript.id),
      references: livePartsOf<ReferenceLike>(
        tables,
        'reference',
        manuscript.id,
      ),
    },
    (style ?? {}) as JournalStyle,
    manuscript as SubmissionMaterials,
  );
  files[claimPath(files, metadata.title)] = [
    zipSync(paperFiles, { level: 6 }),
    { level: 0 },
  ];
};

// The copy offered before a workspace is erased. Works on a database that is
// not open, and leaves it as it was.
export const buildBridgeWorkspaceCopy = async (
  recordsDatabaseName: string,
): Promise<Uint8Array> => {
  const tables = await readStoredTables(recordsDatabaseName);
  if (tables === null) throw new Error('There is no workspace to copy');

  const files: Zippable = {
    'README.txt': strToU8(READ_ME),
    'all-records.json': strToU8(JSON.stringify(tables, null, 2)),
  };
  for (const manuscript of tables.manuscript ?? []) {
    if (manuscript.deletedAt === null || manuscript.deletedAt === undefined) {
      addPaper(files, tables, manuscript);
    }
  }

  return new Promise((resolve, reject) => {
    zip(files, { level: 6 }, (error, data) =>
      error === null ? resolve(data) : reject(error),
    );
  });
};
