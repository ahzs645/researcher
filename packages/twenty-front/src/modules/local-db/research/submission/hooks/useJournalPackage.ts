import { useMemo, useState } from 'react';

import { useAutomaticSavePoint } from '@/local-db/research/components/composer/history/useAutomaticSavePoint';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import { useManuscriptFigureChecks } from '@/local-db/research/hooks/useManuscriptFigureChecks';
import {
  buildManuscriptBundle,
  type ManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import {
  type SubmissionMaterials,
  type SubmissionReadiness,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import {
  describeFile,
  type SubmittedFile,
} from '@/local-db/research/revisions/submissionRounds';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

import {
  createJournalPackage,
  type PackageFile,
} from '@/local-db/research/submission/createJournalPackage';
import {
  type JournalPackageDefinition,
  type PackageStageId,
} from '@/local-db/research/submission/journalPackageDefinition';
import { checkJournalPackage } from '@/local-db/research/submission/packageChecks';
import { type PackageManuscript } from '@/local-db/research/submission/packageDetails';
import { arrangeForJournal } from '@/local-db/research/submission/submissionBundles';

export type MadePackage = {
  stageId: PackageStageId;
  filename: string;
  files: PackageFile[];
  submittedFiles: SubmittedFile[];
  paperRecords: PaperRecords | null;
};

// The checks as the paper stands, and the files once they are asked for.
export const useJournalPackage = ({
  bundle,
  manuscript,
  materials,
  definition,
}: {
  // Of the whole paper, with its citations formatted.
  bundle: ManuscriptBundle;
  manuscript: PackageManuscript;
  materials: SubmissionMaterials;
  definition: JournalPackageDefinition;
}) => {
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const { readPaperForHistory } = useAutomaticSavePoint();
  const [stageId, setStageId] = useState<PackageStageId>(
    definition.stages[0].id,
  );
  const [isMaking, setIsMaking] = useState(false);
  const [made, setMade] = useState<MadePackage | null>(null);
  const [failed, setFailed] = useState<{
    stageId: PackageStageId;
    source: ManuscriptBundle;
    readiness: SubmissionReadiness;
  } | null>(null);
  const stage =
    definition.stages.find(({ id }) => id === stageId) ?? definition.stages[0];
  const { sourceInput } = bundle;
  const { competingInterests } = manuscript;

  const arranged = useMemo(
    () =>
      ({
        ...buildManuscriptBundle(
          arrangeForJournal(sourceInput, definition, competingInterests),
        ),
        citationProvenance: bundle.citationProvenance,
      }) satisfies ManuscriptBundle,
    [bundle.citationProvenance, competingInterests, definition, sourceInput],
  );
  const figureChecks = useManuscriptFigureChecks(arranged);
  const live = useMemo(
    () =>
      checkJournalPackage({
        bundle: arranged,
        sections: sourceInput.sections,
        manuscript,
        materials,
        definition,
        stage,
        figureChecks,
      }),
    [
      arranged,
      definition,
      figureChecks,
      manuscript,
      materials,
      sourceInput.sections,
      stage,
    ],
  );
  // What only the finished files could tell, until something changes.
  const readiness =
    failed !== null && failed.stageId === stage.id && failed.source === bundle
      ? failed.readiness
      : live;

  const make = async () => {
    if (isMaking) return;
    setIsMaking(true);
    setMade(null);
    try {
      const paperRecords = await readPaperForHistory(sourceInput.manuscript.id);
      const result = await createJournalPackage({
        input: sourceInput,
        manuscript,
        materials,
        definition,
        stage,
      });
      if (result.blob === null) {
        setFailed({
          stageId: stage.id,
          source: bundle,
          readiness: result.readiness,
        });
        enqueueErrorSnackBar({
          message: 'No files were made. The list says what to put right.',
        });
        return;
      }
      setFailed(null);
      downloadExportFile({
        filename: result.filename,
        mimeType: 'application/zip',
        content: result.blob,
      });
      setMade({
        stageId: stage.id,
        filename: result.filename,
        files: result.files,
        submittedFiles: await Promise.all(
          result.files
            .filter(({ kind }) => kind !== 'CHECKLIST')
            .map(({ name, bytes }) => describeFile(name, bytes)),
        ),
        paperRecords,
      });
      enqueueSuccessSnackBar({
        message: `${result.filename} has ${result.files.length} files`,
      });
    } catch (error) {
      enqueueErrorSnackBar({
        message: `The files could not be made${error instanceof Error ? `: ${error.message}` : ''}`,
      });
    } finally {
      setIsMaking(false);
    }
  };

  return { stage, setStageId, readiness, isMaking, made, setMade, make };
};
