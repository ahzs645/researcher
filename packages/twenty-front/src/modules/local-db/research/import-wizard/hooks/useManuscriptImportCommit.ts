import { useCallback, useRef, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  type ExistingImportReference,
  type PreparedManuscriptImport,
} from '@/local-db/research/manuscript/manuscriptImportPrepare';
import { type PaperDetails } from '@/local-db/research/manuscript/manuscriptPaperDetails';
import { dedupeReferenceDrafts } from '@/local-db/research/manuscript/manuscriptReferenceStore';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useDeleteOneRecord } from '@/object-record/hooks/useDeleteOneRecord';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type UseManuscriptImportCommitOptions = {
  manuscriptId: string;
  existingSectionCount: number;
  existingReferences: ExistingImportReference[];
};

export type ManuscriptImportCreatedCounts = {
  references: number;
  sections: number;
  figures: number;
};

type ManuscriptImportCreatedRecords = {
  references: string[];
  sections: string[];
  figures: string[];
};

const emptyCreatedRecords = (): ManuscriptImportCreatedRecords => ({
  references: [],
  sections: [],
  figures: [],
});

const emptyCreatedCounts = (): ManuscriptImportCreatedCounts => ({
  references: 0,
  sections: 0,
  figures: 0,
});

export const useManuscriptImportCommit = ({
  manuscriptId,
  existingSectionCount,
  existingReferences,
}: UseManuscriptImportCommitOptions) => {
  const { createOneRecord: createSection } = useCreateOneRecord({
    objectNameSingular: 'manuscriptSection',
  });
  const { createOneRecord: createReference } = useCreateOneRecord({
    objectNameSingular: 'reference',
  });
  const { createOneRecord: createFigure } = useCreateOneRecord({
    objectNameSingular: 'figure',
  });
  const { deleteOneRecord: deleteSection } = useDeleteOneRecord({
    objectNameSingular: 'manuscriptSection',
  });
  const { deleteOneRecord: deleteReference } = useDeleteOneRecord({
    objectNameSingular: 'reference',
  });
  const { deleteOneRecord: deleteFigure } = useDeleteOneRecord({
    objectNameSingular: 'figure',
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const [isCommitting, setIsCommitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [createdCounts, setCreatedCounts] =
    useState<ManuscriptImportCreatedCounts>(emptyCreatedCounts);
  const [createdRecords, setCreatedRecords] =
    useState<ManuscriptImportCreatedRecords>(emptyCreatedRecords);
  // The mutex must update synchronously before React can publish state.
  // oxlint-disable-next-line twenty/no-state-useref
  const commitMutexRef = useRef(false);

  const commitImport = useCallback(
    async (
      preparedImport: PreparedManuscriptImport,
      manuscriptUpdate: PaperDetails,
    ): Promise<boolean> => {
      if (commitMutexRef.current || failed) return false;
      const totalSectionCount = preparedImport.sections.length;
      if (totalSectionCount === 0) {
        enqueueErrorSnackBar({
          message:
            'No sections found — add headings (e.g. ## Methods) and retry',
        });
        return false;
      }
      const { added: referencesToCreate } = dedupeReferenceDrafts(
        existingReferences,
        preparedImport.references,
      );

      commitMutexRef.current = true;
      setIsCommitting(true);
      let currentCreatedCounts = emptyCreatedCounts();
      const currentCreatedRecords = emptyCreatedRecords();
      setCreatedCounts(currentCreatedCounts);
      setCreatedRecords(currentCreatedRecords);
      try {
        for (const reference of referencesToCreate) {
          const created = await createReference({ ...reference, manuscriptId });
          const createdId = (created as { id?: string } | undefined)?.id;
          if (isDefined(createdId))
            currentCreatedRecords.references.push(createdId);
          currentCreatedCounts = {
            ...currentCreatedCounts,
            references: currentCreatedCounts.references + 1,
          };
          setCreatedCounts(currentCreatedCounts);
          setCreatedRecords({
            ...currentCreatedRecords,
            references: [...currentCreatedRecords.references],
          });
        }

        const sectionIdsByOrder = new Map<number, string>();
        for (const section of preparedImport.sections) {
          const created = await createSection({
            name: section.name,
            manuscriptId,
            sectionType: section.sectionType,
            placement: section.placement,
            content: section.content,
            orderIndex: existingSectionCount + section.orderIndex,
            level: section.level ?? 1,
            wordCount: section.wordCount,
            includeInExport:
              section.sectionType === 'REFERENCES' &&
              referencesToCreate.length > 0
                ? false
                : section.includeInExport,
            status: section.status ?? 'DRAFTING',
            ...(section.wordLimit !== undefined
              ? { wordLimit: section.wordLimit }
              : {}),
            ...(section.optionalGroup !== undefined
              ? { optionalGroup: section.optionalGroup }
              : {}),
            ...(section.notes !== undefined ? { notes: section.notes } : {}),
            ...(section.refKey !== undefined ? { refKey: section.refKey } : {}),
          });
          currentCreatedCounts = {
            ...currentCreatedCounts,
            sections: currentCreatedCounts.sections + 1,
          };
          setCreatedCounts(currentCreatedCounts);
          const createdId = (created as { id?: string } | undefined)?.id;
          if (isDefined(createdId)) {
            sectionIdsByOrder.set(section.orderIndex, createdId);
            currentCreatedRecords.sections.push(createdId);
          }
          setCreatedRecords({
            ...currentCreatedRecords,
            sections: [...currentCreatedRecords.sections],
          });
        }

        for (const figure of preparedImport.figures) {
          const { sectionOrderIndex, datasetId, ...record } = figure;
          const hasDataset =
            datasetId !== undefined &&
            isTwentyDataBridgeMode() &&
            isLiveRecord(
              await getBridgeDataSource().db.table('dataset').get(datasetId),
            );
          const created = await createFigure({
            ...record,
            manuscriptId,
            // A chart can only be plotted again where its data is.
            ...(hasDataset ? { datasetId } : {}),
            ...(sectionOrderIndex !== undefined &&
            sectionIdsByOrder.has(sectionOrderIndex)
              ? { sectionId: sectionIdsByOrder.get(sectionOrderIndex) }
              : {}),
          });
          const createdId = (created as { id?: string } | undefined)?.id;
          if (isDefined(createdId))
            currentCreatedRecords.figures.push(createdId);
          currentCreatedCounts = {
            ...currentCreatedCounts,
            figures: currentCreatedCounts.figures + 1,
          };
          setCreatedCounts(currentCreatedCounts);
          setCreatedRecords({
            ...currentCreatedRecords,
            figures: [...currentCreatedRecords.figures],
          });
        }

        if (Object.keys(manuscriptUpdate).length > 0) {
          await updateOneRecord({
            objectNameSingular: 'manuscript',
            idToUpdate: manuscriptId,
            updateOneRecordInput: manuscriptUpdate,
          });
        }

        enqueueSuccessSnackBar({
          message: `${preparedImport.portable ? 'Reconstructed' : 'Imported'} ${totalSectionCount} sections · ${referencesToCreate.length} references · ${preparedImport.linkedCount} citations · ${preparedImport.linkedAssetCount} figure/table links · ${preparedImport.figures.length} figures/tables`,
        });
        return true;
      } catch (error) {
        setFailed(true);
        // Surface the underlying cause — a silent catch made record-validation
        // failures (e.g. invalid SELECT values) undiagnosable from the UI.
        // eslint-disable-next-line no-console
        console.error('Manuscript import commit failed:', error);
        enqueueErrorSnackBar({
          message: `Import failed after creating ${currentCreatedCounts.references} of ${referencesToCreate.length} references, ${currentCreatedCounts.sections} of ${totalSectionCount} sections, and ${currentCreatedCounts.figures} of ${preparedImport.figures.length} figures/tables. ${error instanceof Error ? error.message : ''}`,
        });
        return false;
      } finally {
        commitMutexRef.current = false;
        setIsCommitting(false);
      }
    },
    [
      createFigure,
      createReference,
      createSection,
      enqueueErrorSnackBar,
      enqueueSuccessSnackBar,
      existingSectionCount,
      existingReferences,
      failed,
      manuscriptId,
      updateOneRecord,
    ],
  );

  const rollbackImport = useCallback(async (): Promise<boolean> => {
    if (commitMutexRef.current || !failed) return false;
    commitMutexRef.current = true;
    setIsCommitting(true);
    try {
      for (const figureId of [...createdRecords.figures].reverse()) {
        await deleteFigure(figureId);
      }
      for (const sectionId of [...createdRecords.sections].reverse()) {
        await deleteSection(sectionId);
      }
      for (const referenceId of [...createdRecords.references].reverse()) {
        await deleteReference(referenceId);
      }
      setCreatedRecords(emptyCreatedRecords());
      setCreatedCounts(emptyCreatedCounts());
      setFailed(false);
      enqueueSuccessSnackBar({
        message: 'Partial import rolled back — you can safely retry',
      });
      return true;
    } catch (error) {
      enqueueErrorSnackBar({
        message: `Could not completely roll back the partial import${error instanceof Error ? `: ${error.message}` : ''}`,
      });
      return false;
    } finally {
      commitMutexRef.current = false;
      setIsCommitting(false);
    }
  }, [
    createdRecords,
    deleteFigure,
    deleteReference,
    deleteSection,
    enqueueErrorSnackBar,
    enqueueSuccessSnackBar,
    failed,
  ]);

  return {
    commitImport,
    rollbackImport,
    isCommitting,
    failed,
    createdCounts,
  };
};
