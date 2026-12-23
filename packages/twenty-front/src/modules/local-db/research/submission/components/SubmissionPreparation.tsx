import { useHeldRecord } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { type ManuscriptRecord } from '@/local-db/research/components/composer/manuscriptComposerData';
import {
  type FigureLike,
  type JournalStyle,
  type ReferenceLike,
  type SectionLike,
} from '@/local-db/research/manuscript/manuscriptTypes';

import { useSubmissionRecords } from '@/local-db/research/submission/hooks/useSubmissionRecords';
import { journalPackageOf } from '@/local-db/research/submission/journalPackage';
import { PackageAnswersCard } from './PackageAnswersCard';
import { ResearchAssetsCard } from './ResearchAssetsCard';
import { StatementsCard } from './StatementsCard';

type SubmissionPreparationProps = {
  manuscript: ManuscriptRecord;
  sections: SectionLike[];
  figures: FigureLike[];
  references: ReferenceLike[];
  style: JournalStyle;
  onChanged: () => Promise<unknown>;
  onSaveAnswers: (values: Record<string, string>) => Promise<void>;
  onOpenSection: (sectionId: string) => void;
};

// What a journal with a package of its own asks for beyond the text. Nothing
// for the others.
export const SubmissionPreparation = ({
  manuscript,
  sections,
  figures,
  references,
  style,
  onChanged,
  onSaveAnswers,
  onOpenSection,
}: SubmissionPreparationProps) => {
  useHeldRecord('manuscript', {
    id: manuscript.id,
    researchAssets: manuscript.researchAssets,
  });
  const records = useSubmissionRecords({
    manuscriptId: manuscript.id,
    sectionCount: sections.length,
    onChanged,
  });
  const definition = journalPackageOf(style);
  if (definition === null) return null;
  return (
    <>
      <StatementsCard
        manuscript={manuscript}
        sections={sections}
        references={references}
        definition={definition}
        records={records}
        onOpenSection={onOpenSection}
      />
      <ResearchAssetsCard
        manuscript={manuscript}
        references={references}
        records={records}
      />
      <PackageAnswersCard
        manuscript={manuscript}
        sections={sections}
        figures={figures}
        style={style}
        definition={definition}
        records={records}
        onSaveAnswers={onSaveAnswers}
      />
    </>
  );
};
