import { useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import { slugifyTitle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { type RevisedPaper } from '@/local-db/research/revisions/createMarkedPaper';
import { buildReplyDocument } from '@/local-db/research/revisions/replyDocument';
import { type ReviewerComment } from '@/local-db/research/revisions/reviewerComments';
import { type SubmissionRound } from '@/local-db/research/revisions/submissionRounds';
import { REVIEWER_COMMENT_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

export type ReplyFormat = 'Word' | 'PDF';

export const useReplyExport = ({
  manuscriptId,
  title,
  authors,
  round,
  flushPendingEdits,
  readRevisedPaper,
}: {
  manuscriptId: string;
  title: string;
  authors: string;
  round: SubmissionRound | undefined;
  flushPendingEdits: () => Promise<void>;
  readRevisedPaper: () => Promise<RevisedPaper>;
}) => {
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const [isExporting, setIsExporting] = useState(false);

  const exportReply = async (format: ReplyFormat) => {
    if (round === undefined || isExporting) return;
    setIsExporting(true);
    try {
      await flushPendingEdits();
      // Read from the store: text typed a moment ago is there, and not yet in
      // what this page was drawn from.
      const stored = await getBridgeDataSource()
        .db.table(REVIEWER_COMMENT_OBJECT_NAME)
        .where('manuscriptId')
        .equals(manuscriptId)
        .toArray();
      const comments = stored.filter(
        (record) =>
          isLiveRecord(record) && record.submissionRoundId === round.id,
      ) as unknown as ReviewerComment[];
      const { pages, print } = await readRevisedPaper();
      const reply = buildReplyDocument({
        title,
        authors,
        journalName: round.journalName,
        manuscriptNumber: round.manuscriptNumber,
        comments,
        pages,
        print,
      });
      const content =
        format === 'Word'
          ? await (
              await import('@/local-db/research/revisions/replyWord')
            ).exportReplyToWord(reply)
          : await (
              await import('@/local-db/research/revisions/replyPdf')
            ).exportReplyToPdf(reply);
      const filename = `${slugifyTitle(print(title))}-reply-to-reviewers${reply.draftNotice === null ? '' : '-draft'}.${format === 'Word' ? 'docx' : 'pdf'}`;
      downloadExportFile({ filename, mimeType: content.type, content });
      enqueueSuccessSnackBar({ message: `${filename} is ready` });
    } catch (error) {
      enqueueErrorSnackBar({
        message: `The reply could not be made${error instanceof Error ? `: ${error.message}` : ''}`,
      });
    } finally {
      setIsExporting(false);
    }
  };

  return { exportReply, isExporting };
};
