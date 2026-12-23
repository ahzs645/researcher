import { type ContentHash } from '@/local-db/research/history/researchHistoryTypes';

import {
  type IncomingRecord,
  type IncomingWorkspace,
} from './incomingWorkspace';
import {
  isPaperChildObject,
  WORKSPACE_ARCHIVE_OBJECTS,
} from './workspaceArchiveObjects';
import {
  DELETED_VERSION,
  type RecordVersion,
  type RecordVersions,
} from './workspaceRecordVersions';

export type LocalRecordState = {
  hash: ContentHash;
  isDeleted: boolean;
  label: string;
  manuscriptId?: string;
  // Compared again at the moment of writing, to notice an edit in between.
  updatedAt?: string;
};

export type LocalWorkspaceState = {
  records: Map<string, Map<string, LocalRecordState>>;
  recordVersions: RecordVersions;
};

export type MergeDecision =
  // Both sides are equal.
  | 'SAME'
  | 'ADD'
  | 'UPDATE'
  | 'DELETE'
  // Only this workspace changed it, or only this workspace has it.
  | 'KEEP'
  // Both sides changed it, or there is no way to tell who did.
  | 'ASK';

export type MergeChoice = 'MINE' | 'THEIRS' | 'BOTH';

export type MergeSide = 'LIVE' | 'DELETED' | 'ABSENT';

export type MergeEntry = {
  // `figure:<id>`, unique in a plan.
  key: string;
  objectName: string;
  recordId: string;
  // The paper it is a part of, and is kept twice or left alone with.
  manuscriptId?: string;
  // The paper it is about: that one, or the paper a submission, a review or a
  // Word file belongs to without being part of its versions.
  aboutManuscriptId?: string;
  label: string;
  decision: MergeDecision;
  mine: MergeSide;
  theirs: MergeSide;
  // Set on an ASK where the two copies share no earlier version.
  hasNoSharedVersion?: true;
};

export type WorkspaceMergePlan = {
  entries: MergeEntry[];
  // Paper id to its title, for every paper on either side.
  paperTitles: Map<string, string>;
};

const sideOf = (record: { isDeleted: boolean } | undefined): MergeSide =>
  record === undefined ? 'ABSENT' : record.isDeleted ? 'DELETED' : 'LIVE';

const textOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim().length > 0 ? value : fallback;

export const incomingLabel = (record: IncomingRecord): string =>
  textOr(
    record.storedForm.name ?? record.storedForm.title,
    textOr(record.storedForm.refKey, 'Untitled'),
  );

// What a record was when the two copies last agreed. `null` is "not there",
// and `undefined` is "no shared version is known".
type SharedVersion = ContentHash | null | undefined;

const decide = (
  mine: LocalRecordState | undefined,
  theirs: IncomingRecord | undefined,
  shared: SharedVersion,
): MergeDecision => {
  const mineHash = mine === undefined || mine.isDeleted ? null : mine.hash;
  const theirsHash =
    theirs === undefined || theirs.isDeleted ? null : theirs.hash;
  if (mineHash === theirsHash) {
    // Deleted there and never here: bring it along, still deleted.
    return mine === undefined && theirs !== undefined ? 'ADD' : 'SAME';
  }
  if (shared === undefined) {
    if (mine === undefined) return 'ADD';
    if (theirs === undefined) return 'KEEP';
    return 'ASK';
  }
  if (theirsHash === shared) return 'KEEP';
  if (mineHash !== shared) return 'ASK';
  if (theirsHash === null) return 'DELETE';
  return mine === undefined ? 'ADD' : 'UPDATE';
};

const versionOf = (
  record: { hash: ContentHash; isDeleted: boolean } | undefined,
): RecordVersion | undefined =>
  record === undefined
    ? undefined
    : record.isDeleted
      ? DELETED_VERSION
      : record.hash;

// For records without save points. One side moved on alone exactly when the
// other side's version is among the versions it had before.
const sharedFromVersions = (
  mine: LocalRecordState,
  theirs: IncomingRecord,
  mineEntry: RecordVersions[string][string] | undefined,
  theirsEntry: RecordVersions[string][string] | undefined,
): SharedVersion => {
  const mineVersion = versionOf(mine) as RecordVersion;
  const theirsVersion = versionOf(theirs) as RecordVersion;
  const isOwnOriginal = (
    version: RecordVersion,
    entry: RecordVersions[string][string] | undefined,
  ) => entry?.builtIn !== undefined && entry.builtIn === version;
  const theirsMovedOn =
    theirsEntry?.versions.includes(mineVersion) === true ||
    // Never edited here, so an edited one replaces nothing of the author's.
    isOwnOriginal(mineVersion, mineEntry);
  const mineMovedOn =
    mineEntry?.versions.includes(theirsVersion) === true ||
    isOwnOriginal(theirsVersion, theirsEntry);
  // Two untouched built-in journals from different releases: keep this one's.
  if (
    isOwnOriginal(mineVersion, mineEntry) &&
    isOwnOriginal(theirsVersion, theirsEntry)
  ) {
    return theirs.isDeleted ? null : theirs.hash;
  }
  if (theirsMovedOn === mineMovedOn) return undefined;
  const shared = theirsMovedOn ? mine : theirs;
  return shared.isDeleted ? null : shared.hash;
};

const manuscriptIdOf = (
  objectName: string,
  recordId: string,
  mine: LocalRecordState | undefined,
  theirs: IncomingRecord | undefined,
): string | undefined => {
  if (objectName === 'manuscript') return recordId;
  if (!isPaperChildObject(objectName)) return undefined;
  const theirsId = theirs?.storedForm.manuscriptId;
  return typeof theirsId === 'string' ? theirsId : mine?.manuscriptId;
};

const aboutManuscriptIdOf = (
  mine: LocalRecordState | undefined,
  theirs: IncomingRecord | undefined,
): string | undefined => {
  const theirsId =
    theirs?.storedForm.manuscriptId ?? theirs?.storedForm.paperId;
  return typeof theirsId === 'string' ? theirsId : mine?.manuscriptId;
};

export const planWorkspaceMerge = ({
  local,
  incoming,
  sharedRecordsOf,
}: {
  local: LocalWorkspaceState;
  incoming: Pick<
    IncomingWorkspace,
    'scope' | 'records' | 'recordVersions' | 'leftOutObjects'
  >;
  // The records of the last save point both copies of a paper have.
  sharedRecordsOf: (
    manuscriptId: string,
  ) => Record<string, Record<string, ContentHash>> | undefined;
}): WorkspaceMergePlan => {
  const entries: MergeEntry[] = [];
  const paperTitles = new Map<string, string>();
  local.records
    .get('manuscript')
    ?.forEach((record, id) => paperTitles.set(id, record.label));
  incoming.records.get('manuscript')?.forEach((record, id) => {
    if (!paperTitles.has(id)) paperTitles.set(id, incomingLabel(record));
  });

  const sharedVersion = (
    objectName: string,
    recordId: string,
    mine: LocalRecordState | undefined,
    theirs: IncomingRecord | undefined,
  ): SharedVersion => {
    if (objectName === 'manuscript' || isPaperChildObject(objectName)) {
      // A part can have moved between papers, so both owners are asked.
      const owners = new Set(
        objectName === 'manuscript'
          ? [recordId]
          : [theirs?.storedForm.manuscriptId, mine?.manuscriptId],
      );
      let isKnown = false;
      for (const owner of owners) {
        if (typeof owner !== 'string') continue;
        const shared = sharedRecordsOf(owner);
        if (shared === undefined) continue;
        isKnown = true;
        const hash = shared[objectName]?.[recordId];
        if (hash !== undefined) return hash;
      }
      if (isKnown) return null;
    }
    return mine === undefined || theirs === undefined
      ? undefined
      : sharedFromVersions(
          mine,
          theirs,
          local.recordVersions[objectName]?.[recordId],
          incoming.recordVersions[objectName]?.[recordId],
        );
  };

  for (const objectName of WORKSPACE_ARCHIVE_OBJECTS) {
    const mineById = local.records.get(objectName) ?? new Map();
    const theirsById = incoming.records.get(objectName) ?? new Map();
    for (const recordId of new Set<string>([
      ...theirsById.keys(),
      ...mineById.keys(),
    ])) {
      const mine: LocalRecordState | undefined = mineById.get(recordId);
      const theirs: IncomingRecord | undefined = theirsById.get(recordId);
      const manuscriptId = manuscriptIdOf(objectName, recordId, mine, theirs);
      const aboutManuscriptId =
        manuscriptId ?? aboutManuscriptIdOf(mine, theirs);
      const shared =
        incoming.leftOutObjects?.includes(objectName) === true
          ? undefined
          : sharedVersion(objectName, recordId, mine, theirs);
      const decision = decide(mine, theirs, shared);
      entries.push({
        key: `${objectName}:${recordId}`,
        objectName,
        recordId,
        ...(manuscriptId === undefined ? {} : { manuscriptId }),
        ...(aboutManuscriptId === undefined ? {} : { aboutManuscriptId }),
        label: mine?.label ?? (theirs ? incomingLabel(theirs) : 'Untitled'),
        decision,
        mine: sideOf(mine),
        theirs: sideOf(theirs),
        ...(decision === 'ASK' && shared === undefined
          ? { hasNoSharedVersion: true as const }
          : {}),
      });
    }
  }
  askAboutDeletedPapers(entries);
  return { entries, paperTitles };
};

const CHANGES_BY_OWNER: Record<'mine' | 'theirs', MergeDecision[]> = {
  mine: ['KEEP', 'ASK'],
  theirs: ['ADD', 'UPDATE', 'DELETE', 'ASK'],
};

// A paper deleted on one side while a section, a figure or a reply to its
// reviewers was edited on the other is a conflict, even though the paper's own record did not change.
const askAboutDeletedPapers = (entries: MergeEntry[]): void => {
  for (const paper of entries) {
    if (paper.objectName !== 'manuscript') continue;
    const survivor =
      paper.decision === 'DELETE' && paper.mine === 'LIVE'
        ? 'mine'
        : paper.decision === 'KEEP' &&
            paper.mine !== 'LIVE' &&
            paper.theirs === 'LIVE'
          ? 'theirs'
          : undefined;
    if (
      survivor !== undefined &&
      entries.some(
        (entry) =>
          entry !== paper &&
          entry.aboutManuscriptId === paper.recordId &&
          CHANGES_BY_OWNER[survivor].includes(entry.decision),
      )
    ) {
      paper.decision = 'ASK';
    }
  }
};

export type MergeCounts = Record<MergeDecision, number>;

export const countDecisions = (entries: MergeEntry[]): MergeCounts => {
  const counts: MergeCounts = {
    SAME: 0,
    ADD: 0,
    UPDATE: 0,
    DELETE: 0,
    KEEP: 0,
    ASK: 0,
  };
  for (const entry of entries) counts[entry.decision] += 1;
  return counts;
};
