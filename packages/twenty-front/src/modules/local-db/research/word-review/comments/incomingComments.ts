import { type DataSourceRecord } from 'twenty-shared/data-source';

import { RESEARCH_OBJECT_SPECS } from '@/local-db/research/researchObjectModel';
import { checkedFieldValue } from '@/local-db/research/workspace-archive/paperZipFields';
import { WorkspaceArchiveError } from '@/local-db/research/workspace-archive/workspaceArchiveFormat';

import { COMMENT_OBJECT_NAME } from './commentFields';
import { withCopiedCommentLinks } from './commentStore';

const FIELD_NAMES = [
  'name',
  ...(RESEARCH_OBJECT_SPECS.find(
    ({ nameSingular }) => nameSingular === COMMENT_OBJECT_NAME,
  )?.fields.map(({ name }) => name) ?? []),
];

// The comments of a paper's ZIP as records of this workspace. `newIds` is
// given when the paper itself gets other ids here than it had there.
export const incomingComments = ({
  comments,
  manuscriptId,
  importedAt,
  newIds,
}: {
  comments: unknown;
  manuscriptId: string;
  importedAt: string;
  newIds: ReadonlyMap<string, string> | undefined;
}): DataSourceRecord[] => {
  const areRecords =
    Array.isArray(comments) &&
    comments.every(
      (comment) =>
        typeof comment === 'object' &&
        comment !== null &&
        typeof comment.id === 'string',
    );
  if (!areRecords) {
    throw new WorkspaceArchiveError(
      '“comments” in research-paper.json should be a list of comments. Nothing was imported.',
    );
  }
  return (comments as Record<string, unknown>[]).map((comment) => {
    const id = String(comment.id);
    const record: DataSourceRecord = {
      id: newIds?.get(id) ?? id,
      createdAt:
        typeof comment.createdAt === 'string' ? comment.createdAt : importedAt,
      manuscriptId,
      ...Object.fromEntries(
        FIELD_NAMES.flatMap((fieldName) => {
          const value = checkedFieldValue(
            COMMENT_OBJECT_NAME,
            fieldName,
            comment[fieldName],
          );
          return value === undefined ? [] : [[fieldName, value]];
        }),
      ),
    };
    return newIds === undefined
      ? record
      : withCopiedCommentLinks(record, (oldId) => newIds.get(oldId));
  });
};
