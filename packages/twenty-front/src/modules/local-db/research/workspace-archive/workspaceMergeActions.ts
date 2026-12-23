import { type DataSourceRecord } from 'twenty-shared/data-source';

import { COMMENT_OBJECT_NAME } from '@/local-db/research/word-review/comments/commentFields';
import { withCopiedCommentLinks } from '@/local-db/research/word-review/comments/commentStore';

import {
  type IncomingWorkspace,
  loadIncomingRecord,
} from './incomingWorkspace';
import { WorkspaceArchiveError } from './workspaceArchiveFormat';
import {
  isPaperChildObject,
  PAPER_CHILD_OBJECTS,
} from './workspaceArchiveObjects';
import {
  type MergeChoice,
  type MergeEntry,
  type WorkspaceMergePlan,
} from './workspaceMergePlan';

export type MergeAction = {
  entry: MergeEntry;
  kind:
    | 'NONE'
    // Their record takes the place of ours, or is added.
    | 'WRITE'
    | 'DELETE'
    // Their record is added next to ours.
    | 'COPY'
    // Their whole paper is added next to ours.
    | 'COPY_PAPER';
};

export const canKeepBoth = (entry: MergeEntry): boolean =>
  entry.mine === 'LIVE' && entry.theirs === 'LIVE';

const actionFor = (
  entry: MergeEntry,
  choice: MergeChoice | undefined,
): MergeAction['kind'] => {
  switch (entry.decision) {
    case 'SAME':
    case 'KEEP':
      return 'NONE';
    case 'ADD':
    case 'UPDATE':
      return 'WRITE';
    case 'DELETE':
      return entry.theirs === 'ABSENT' ? 'DELETE' : 'WRITE';
    case 'ASK':
      if (choice === undefined) {
        throw new WorkspaceArchiveError(
          `Choose which version of “${entry.label}” to keep.`,
        );
      }
      if (choice === 'MINE') return 'NONE';
      if (choice === 'THEIRS') {
        return entry.theirs === 'ABSENT' ? 'DELETE' : 'WRITE';
      }
      if (!canKeepBoth(entry)) return 'NONE';
      return entry.objectName === 'manuscript' ? 'COPY_PAPER' : 'COPY';
  }
};

export const resolveMergeActions = (
  plan: WorkspaceMergePlan,
  choices: ReadonlyMap<string, MergeChoice>,
): MergeAction[] => {
  // Keeping both papers, or keeping mine deleted, leaves mine entirely alone.
  const untouchedPapers = new Set(
    plan.entries
      .filter((entry) => {
        if (entry.objectName !== 'manuscript' || entry.decision !== 'ASK') {
          return false;
        }
        const choice = choices.get(entry.key);
        return (
          (choice === 'BOTH' && canKeepBoth(entry)) ||
          (choice === 'MINE' && entry.mine !== 'LIVE')
        );
      })
      .map(({ recordId }) => recordId),
  );
  return plan.entries.map((entry) => ({
    entry,
    kind:
      entry.objectName !== 'manuscript' &&
      entry.manuscriptId !== undefined &&
      untouchedPapers.has(entry.manuscriptId)
        ? 'NONE'
        : actionFor(entry, choices.get(entry.key)),
  }));
};

export type RecordWrite = { objectName: string; record: DataSourceRecord };

const COPY_SUFFIX = ' (imported copy)';

// Keys that prose refers to, which have to stay unique in a paper.
const UNIQUE_KEY_FIELDS: Record<string, string> = {
  figure: 'refKey',
  reference: 'citationKey',
};

const stampCopy = (now: string) => ({
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
});

export const copyIncomingRecord = async ({
  incoming,
  objectName,
  recordId,
  now,
  createId,
  takenKeys,
}: {
  incoming: IncomingWorkspace;
  objectName: string;
  recordId: string;
  now: string;
  createId: () => string;
  takenKeys: Set<string>;
}): Promise<RecordWrite> => {
  const theirs = incoming.records.get(objectName)?.get(recordId);
  if (theirs === undefined) {
    throw new WorkspaceArchiveError('A record to copy is missing.');
  }
  const record = await loadIncomingRecord(incoming, theirs);
  const labelField = typeof record.name === 'string' ? 'name' : 'title';
  const copy: DataSourceRecord = {
    ...record,
    ...stampCopy(now),
    id: createId(),
    ...(typeof record[labelField] === 'string'
      ? { [labelField]: `${String(record[labelField])}${COPY_SUFFIX}` }
      : {}),
    // Right after the one it is an alternative to.
    ...(typeof record.orderIndex === 'number'
      ? { orderIndex: record.orderIndex + 0.5 }
      : {}),
  };
  const keyField = UNIQUE_KEY_FIELDS[objectName];
  if (keyField !== undefined && typeof record[keyField] === 'string') {
    let key = `${String(record[keyField])}-imported`;
    for (let attempt = 2; takenKeys.has(key); attempt += 1) {
      key = `${String(record[keyField])}-imported-${attempt}`;
    }
    takenKeys.add(key);
    copy[keyField] = key;
  }
  return { objectName, record: copy };
};

// The whole paper again under ids of its own, so it can live next to the
// original. Its save points name the old ids, so the copy starts without them.
export const copyIncomingPaper = async ({
  incoming,
  manuscriptId,
  now,
  createId,
  nameSuffix = COPY_SUFFIX,
}: {
  incoming: IncomingWorkspace;
  manuscriptId: string;
  now: string;
  createId: () => string;
  nameSuffix?: string;
}): Promise<{ manuscriptId: string; writes: RecordWrite[] }> => {
  const theirs = incoming.records.get('manuscript')?.get(manuscriptId);
  if (theirs === undefined) {
    throw new WorkspaceArchiveError('The paper to copy is missing.');
  }
  const newManuscriptId = createId();
  const manuscript = await loadIncomingRecord(incoming, theirs);
  const writes: RecordWrite[] = [
    {
      objectName: 'manuscript',
      record: {
        ...manuscript,
        ...stampCopy(now),
        id: newManuscriptId,
        name: `${String(manuscript.name ?? 'Untitled')}${nameSuffix}`,
      },
    },
  ];
  const newIds = new Map<string, string>();
  for (const objectName of PAPER_CHILD_OBJECTS) {
    for (const [id, child] of incoming.records.get(objectName) ?? []) {
      if (child.storedForm.manuscriptId !== manuscriptId || child.isDeleted) {
        continue;
      }
      const newId = createId();
      newIds.set(id, newId);
      writes.push({
        objectName,
        record: {
          ...(await loadIncomingRecord(incoming, child)),
          ...stampCopy(now),
          id: newId,
          manuscriptId: newManuscriptId,
        },
      });
    }
  }
  for (const { objectName, record } of writes) {
    if (!isPaperChildObject(objectName)) continue;
    const newSectionId =
      typeof record.sectionId === 'string'
        ? newIds.get(record.sectionId)
        : undefined;
    if (newSectionId !== undefined) record.sectionId = newSectionId;
    if (objectName === COMMENT_OBJECT_NAME) {
      Object.assign(
        record,
        withCopiedCommentLinks(record, (id) =>
          id === manuscriptId ? newManuscriptId : newIds.get(id),
        ),
      );
    }
  }
  return { manuscriptId: newManuscriptId, writes };
};
