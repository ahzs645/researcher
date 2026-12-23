import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

// Papers have save points. Projects, grants, journal templates and the other
// records do not, so for each of those the workspace remembers the fingerprints
// it had whenever it was exported or imported. That is enough to tell which
// side changed a record since two copies last met.

export const DELETED_VERSION = 'deleted';
export type RecordVersion = ContentHash | typeof DELETED_VERSION;

export type RecordVersionEntry = {
  // Oldest first. The last one is the version at the last export or import.
  versions: RecordVersion[];
  // What the app itself ships for this record, for the built-in journals.
  builtIn?: ContentHash;
};

export type RecordVersions = Record<string, Record<string, RecordVersionEntry>>;

const MAXIMUM_VERSIONS = 50;

export const withRecordVersion = (
  versions: readonly RecordVersion[],
  version: RecordVersion,
): RecordVersion[] =>
  [...versions.filter((known) => known !== version), version].slice(
    -MAXIMUM_VERSIONS,
  );

const isRecordOf = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Anything unreadable is dropped. The cost is a question to the author where
// the answer could have been worked out, never a wrong answer.
export const parseRecordVersions = (value: unknown): RecordVersions => {
  if (!isRecordOf(value)) return {};
  const parseEntry = (entry: unknown): RecordVersionEntry | null =>
    isRecordOf(entry) &&
    Array.isArray(entry.versions) &&
    entry.versions.every((version) => typeof version === 'string')
      ? {
          versions: entry.versions as RecordVersion[],
          ...(typeof entry.builtIn === 'string'
            ? { builtIn: entry.builtIn }
            : {}),
        }
      : null;
  return Object.fromEntries(
    Object.entries(value).map(([objectName, entries]) => [
      objectName,
      Object.fromEntries(
        Object.entries(isRecordOf(entries) ? entries : {}).flatMap(
          ([id, entry]) => {
            const parsed = parseEntry(entry);
            return parsed === null ? [] : [[id, parsed]];
          },
        ),
      ),
    ]),
  );
};
