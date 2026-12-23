import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { countWords } from '@/local-db/research/manuscript/manuscriptAssembly';
import { type SectionLike } from '@/local-db/research/manuscript/manuscriptTypes';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import { type PackageStatement } from '@/local-db/research/submission/journalPackageDefinition';

type PackageFieldUpdate = {
  contributorDetails?: string;
  researchAssets?: string;
};

// The saves of the submission cards. Each says whether it worked, and the
// composer shows it like any other save.
export const useSubmissionRecords = ({
  manuscriptId,
  sectionCount,
  onChanged,
}: {
  manuscriptId: string;
  sectionCount: number;
  onChanged: () => Promise<unknown>;
}) => {
  const { updateOneRecord } = useUpdateOneRecord();
  const { createOneRecord: createSection } = useCreateOneRecord({
    objectNameSingular: 'manuscriptSection',
  });
  const { trackSave } = useManuscriptSaveStatus();
  const { enqueueErrorSnackBar } = useSnackBar();

  const attempt = async (
    save: () => Promise<unknown>,
    failure: string,
    source?: string,
  ): Promise<boolean> => {
    try {
      await trackSave(async () => {
        await save();
        await onChanged();
      }, source);
      return true;
    } catch {
      enqueueErrorSnackBar({ message: failure });
      return false;
    }
  };

  const saveFields = (update: PackageFieldUpdate, source: string) =>
    attempt(
      () =>
        updateOneRecord({
          objectNameSingular: 'manuscript',
          idToUpdate: manuscriptId,
          updateOneRecordInput: update,
        }),
      'Could not save. Your changes are still here.',
      source,
    );

  const addStatement = (
    { heading, sectionType }: Pick<PackageStatement, 'heading' | 'sectionType'>,
    content: string,
  ) =>
    attempt(
      () =>
        createSection({
          name: heading,
          manuscriptId,
          sectionType: sectionType ?? 'OTHER',
          placement: 'BACK_MATTER',
          orderIndex: sectionCount,
          level: 1,
          status: 'DRAFTING',
          includeInExport: true,
          content,
          wordCount: countWords(content),
        }),
      `Could not add “${heading}”`,
    );

  const saveSectionText = (
    section: Pick<SectionLike, 'id' | 'name'>,
    content: string,
  ) =>
    attempt(
      () =>
        updateOneRecord({
          objectNameSingular: 'manuscriptSection',
          idToUpdate: section.id,
          updateOneRecordInput: { content, wordCount: countWords(content) },
        }),
      `Could not change “${section.name ?? 'the section'}”`,
    );

  return { addStatement, saveFields, saveSectionText };
};
