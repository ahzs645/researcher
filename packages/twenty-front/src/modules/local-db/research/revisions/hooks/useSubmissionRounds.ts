import { useMemo } from 'react';

import { useDeletedSnackBar } from '@/local-db/research/components/composer/hooks/useDeletedSnackBar';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  isResearchHistoryAvailable,
  recordSavePoint,
} from '@/local-db/research/history/researchHistoryWorkspace';
import {
  parseSubmittedFiles,
  roundTitle,
  serializeSubmittedFiles,
  sortRounds,
  type SubmissionRound,
  type SubmittedFile,
  withSubmittedFiles,
} from '@/local-db/research/revisions/submissionRounds';
import { SUBMISSION_ROUND_OBJECT_NAME } from '@/local-db/research/submission/submissionObjectSpecs';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';

const ROUND_GQL = {
  id: true,
  createdAt: true,
  name: true,
  journalName: true,
  stage: true,
  submittedAt: true,
  decision: true,
  decidedAt: true,
  manuscriptNumber: true,
  savePointId: true,
  files: true,
  orderIndex: true,
  notes: true,
  manuscriptId: true,
};

export type NewSubmissionRound = {
  journalName: string;
  stage: string;
  files: SubmittedFile[];
  // The paper the files were made from. The version of now if absent.
  paperRecords?: PaperRecords;
  // A version that is in the history already.
  savePointId?: string;
};

export const useSubmissionRounds = (manuscriptId: string) => {
  const { records, loading, refetch } = useFindManyRecords({
    objectNameSingular: SUBMISSION_ROUND_OBJECT_NAME,
    recordGqlFields: ROUND_GQL,
    filter: { manuscriptId: { eq: manuscriptId } },
  });
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: SUBMISSION_ROUND_OBJECT_NAME,
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const { deleteOneRecord } = useDeleteOneRecord({
    objectNameSingular: SUBMISSION_ROUND_OBJECT_NAME,
  });
  const { trackSave } = useManuscriptSaveStatus();
  const showDeleted = useDeletedSnackBar();
  const rounds = useMemo(
    () => sortRounds(records as unknown as SubmissionRound[]),
    [records],
  );

  const addRound = ({
    journalName,
    stage,
    files,
    paperRecords,
    savePointId: knownSavePointId,
  }: NewSubmissionRound): Promise<string | undefined> =>
    trackSave(async () => {
      const name = roundTitle(journalName, stage);
      // By hand, so that clearing out automatic save points never takes the
      // version that was sent.
      const savePointId =
        knownSavePointId ??
        (isResearchHistoryAvailable()
          ? (
              await recordSavePoint({
                manuscriptId,
                kind: 'MANUAL',
                message: `Sent to ${name}`,
                paperRecords,
              })
            ).savePoint.id
          : '');
      const created = await createOneRecord({
        name,
        manuscriptId,
        journalName,
        stage,
        submittedAt: new Date().toISOString(),
        decision: 'PENDING',
        savePointId,
        files: serializeSubmittedFiles(files),
        orderIndex:
          Math.max(-1, ...rounds.map(({ orderIndex }) => orderIndex ?? 0)) + 1,
      });
      await refetch();
      return (created as { id?: string } | undefined)?.id;
    });

  const updateRound = (
    roundId: string,
    update: Partial<Omit<SubmissionRound, 'id'>>,
    source?: string,
  ): Promise<void> =>
    trackSave(async () => {
      await updateOneRecord({
        objectNameSingular: SUBMISSION_ROUND_OBJECT_NAME,
        idToUpdate: roundId,
        updateOneRecordInput: update,
      });
      await refetch();
    }, source);

  const addFiles = (round: SubmissionRound, files: SubmittedFile[]) =>
    updateRound(round.id, {
      files: serializeSubmittedFiles(
        withSubmittedFiles(parseSubmittedFiles(round.files), files),
      ),
    });

  const deleteRound = async (roundId: string): Promise<void> => {
    await trackSave(() => deleteOneRecord(roundId));
    await refetch();
    showDeleted(
      SUBMISSION_ROUND_OBJECT_NAME,
      [roundId],
      'Submission removed. Its save point is still in History.',
    );
  };

  return {
    rounds,
    isLoading: loading,
    addRound,
    updateRound,
    addFiles,
    deleteRound,
  };
};
