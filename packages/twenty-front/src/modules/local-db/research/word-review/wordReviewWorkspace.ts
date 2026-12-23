import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { announceWorkspaceChange } from '@/local-db/data-source/workspaceChanges';
import { getWorkspaceHistoryStore } from '@/local-db/research/history/researchHistoryWorkspace';
import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';

import { applyReview, type ApplyReviewResult } from './applyReview';
import { COMMENT_OBJECT_NAME } from './comments/commentFields';
import {
  addComment,
  changeComment,
  copyComments,
  followTextChange,
  listComments,
  type NewComment,
  setCommentDeleted,
} from './comments/commentStore';
import { splitHiddenComments, wordComments } from './comments/exportComments';
import { receiveWordFile } from './receiveWordFile';
import {
  changeDecisions,
  removeReview,
  saveSentCopy,
  WORD_REVIEW_OBJECT_NAME,
} from './reviewStore';
import { markWordFile } from './wordReviewExport';
import { type ReviewDecisions } from './wordReviewTypes';

// The review and the comments of the papers kept in this browser. Written past
// the data source, so each change is announced: to open editors here, and to
// the other tabs.
const announce = (objectName: string, recordIds: string[]) => {
  if (recordIds.length === 0) return;
  announceWorkspaceChange(
    { databaseName: getBridgeDataSource().db.name, objectName, recordIds },
    { isUnknownHere: true },
  );
};

export const prepareWordFile = async ({
  file,
  bundle,
  fileName,
  savePointId,
  includesComments,
}: {
  file: Blob;
  bundle: ManuscriptBundle;
  fileName: string;
  savePointId?: string;
  includesComments: boolean;
}): Promise<{ file: Blob; leftOutCommentCount: number }> => {
  const { db } = getBridgeDataSource();
  const comments = includesComments
    ? await listComments(db, bundle.sourceInput.manuscript.id)
    : [];
  let leftOutCommentCount = 0;
  const marked = await markWordFile({
    file,
    bundle,
    fileName,
    ...(savePointId === undefined ? {} : { savePointId }),
    editBeforeSave: (editor, sentCopy) => {
      const { shown, leftOut } = splitHiddenComments(
        comments,
        sentCopy,
        new Set(bundle.paperText.switchedOffParts.map(({ id }) => id)),
      );
      leftOutCommentCount = leftOut.length;
      if (shown.length > 0) {
        editor.addComments(wordComments(shown, sentCopy));
      }
    },
  });
  await saveSentCopy(db, marked.sentCopy);
  return { file: marked.file, leftOutCommentCount };
};

export const bringBackWordFile = async (
  file: File,
  bundle: ManuscriptBundle,
) => {
  const received = await receiveWordFile({
    bytes: new Uint8Array(await file.arrayBuffer()),
    fileName: file.name,
    bundle,
    database: getBridgeDataSource().db,
    history: getWorkspaceHistoryStore(),
  });
  if (!received.isKnown) {
    announce(WORD_REVIEW_OBJECT_NAME, [received.review.id]);
  }
  return received;
};

export const decideReviewItems = async (
  reviewId: string,
  changes: Record<string, ReviewDecisions[string] | undefined>,
): Promise<ReviewDecisions> => {
  const decisions = await changeDecisions(
    getBridgeDataSource().db,
    reviewId,
    changes,
  );
  announce(WORD_REVIEW_OBJECT_NAME, [reviewId]);
  return decisions;
};

export const deleteReview = async (reviewId: string): Promise<void> => {
  await removeReview(getBridgeDataSource().db, reviewId);
  announce(WORD_REVIEW_OBJECT_NAME, [reviewId]);
};

export const applyWordReview = async (
  manuscriptId: string,
  reviewId: string,
): Promise<ApplyReviewResult> => {
  const result = await applyReview({
    database: getBridgeDataSource().db,
    store: getWorkspaceHistoryStore(),
    manuscriptId,
    reviewId,
  });
  if (result.status === 'APPLIED') {
    for (const [objectName, ids] of Object.entries(result.changedRecordIds)) {
      announce(objectName, ids);
    }
  }
  return result;
};

export const editComment = async (
  id: string,
  change: { body?: string; isResolved?: boolean },
): Promise<void> => {
  await changeComment(getBridgeDataSource().db, id, change);
  announce(COMMENT_OBJECT_NAME, [id]);
};

export const writeComment = async (comment: NewComment): Promise<void> => {
  const { id } = await addComment(getBridgeDataSource().db, comment);
  announce(COMMENT_OBJECT_NAME, [id]);
  // An answer to something settled opens it again.
  if (comment.parentCommentId !== undefined) {
    await editComment(comment.parentCommentId, { isResolved: false });
  }
};

export const copyPaperComments = async (
  manuscriptId: string,
  copyId: string,
  newIds: ReadonlyMap<string, string>,
): Promise<void> => {
  announce(
    COMMENT_OBJECT_NAME,
    await copyComments(getBridgeDataSource().db, manuscriptId, copyId, newIds),
  );
};

export const deleteComment = async (id: string): Promise<string[]> => {
  const ids = await setCommentDeleted(getBridgeDataSource().db, id, true);
  announce(COMMENT_OBJECT_NAME, ids);
  return ids;
};

const readSectionText = async (
  sectionId: string,
): Promise<string | undefined> => {
  const section = await getBridgeDataSource()
    .db.table('manuscriptSection')
    .get(sectionId);
  return section === undefined ? undefined : String(section.content ?? '');
};

// Saves the text of a section, and keeps its comments on their words. A
// comment that cannot follow stays where it was, and never stops the save.
export const saveTextWithComments = async (
  manuscriptId: string,
  sectionId: string,
  save: () => Promise<void>,
): Promise<void> => {
  const before = await readSectionText(sectionId).catch(() => undefined);
  await save();
  try {
    const after = await readSectionText(sectionId);
    if (before === undefined || after === undefined) return;
    announce(
      COMMENT_OBJECT_NAME,
      await followTextChange(getBridgeDataSource().db, {
        manuscriptId,
        field: {
          objectName: 'manuscriptSection',
          recordId: sectionId,
          field: 'content',
        },
        before,
        after,
      }),
    );
  } catch {
    // Their words still find them.
  }
};
