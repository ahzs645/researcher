import { useEffect, useMemo, useState } from 'react';

import { useAutomaticSavePoint } from '@/local-db/research/components/composer/history/useAutomaticSavePoint';
import { useManuscriptImportCommit } from '@/local-db/research/import-wizard/hooks/useManuscriptImportCommit';
import { type ManuscriptImportWizardOptions } from '@/local-db/research/import-wizard/states/manuscriptImportWizardState';
import { paperDetailsFromDocument } from '@/local-db/research/import-wizard/utils/paperDetailsFromDocument';
import { buildManuscriptImportSummary } from '@/local-db/research/import-wizard/utils/buildManuscriptImportSummary';
import {
  type ImportedDocument,
  type ImportedSectionDraft,
} from '@/local-db/research/manuscript/manuscriptDocImport';
import { prepareManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import {
  listReplacedPaperDetails,
  PAPER_DETAIL_FIELDS,
  type PaperDetails,
  withoutReplacedPaperDetails,
} from '@/local-db/research/manuscript/manuscriptPaperDetails';
import { findExistingSectionMatch } from '@/local-db/research/manuscript/manuscriptSectionDedupe';
import { buildSubmissionTransposeUpdate } from '@/local-db/research/manuscript/manuscriptSubmissionTranspose';
import { useFindOneRecord } from '@/object-record/hooks/useFindOneRecord';

type UseManuscriptImportReviewStateProps = {
  initialDocument: ImportedDocument;
  sourceName: string;
  reconcile: boolean;
  options: ManuscriptImportWizardOptions;
  onClose: () => void;
  registerCommitState: (isCommitting: boolean) => void;
};

const PAPER_DETAIL_GQL_FIELDS = Object.fromEntries(
  ['id', ...PAPER_DETAIL_FIELDS].map((fieldName) => [fieldName, true]),
);

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

export const useManuscriptImportReviewState = ({
  initialDocument,
  sourceName,
  reconcile,
  options,
  onClose,
  registerCommitState,
}: UseManuscriptImportReviewStateProps) => {
  const [document, setDocument] = useState(initialDocument);
  const [transposeDeclarations, setTransposeDeclarations] = useState(true);
  const [replacesPaperDetails, setReplacesPaperDetails] = useState(false);
  const [importAnywaySectionIndexes, setImportAnywaySectionIndexes] = useState(
    () => new Set<number>(),
  );
  const basePreparedImport = useMemo(
    () =>
      prepareManuscriptImport(document, reconcile, {
        existingReferences: options.existingReferences,
        existingFigureRefKeys: options.existingFigureRefKeys,
      }),
    [
      document,
      options.existingFigureRefKeys,
      options.existingReferences,
      reconcile,
    ],
  );
  const existingMatches = useMemo(
    () =>
      basePreparedImport.sections.map((section) =>
        findExistingSectionMatch(section, options.existingSections),
      ),
    [basePreparedImport.sections, options.existingSections],
  );
  const preparedImport = useMemo(
    () => ({
      ...basePreparedImport,
      sections: basePreparedImport.sections
        .map((section, sectionIndex) =>
          existingMatches[sectionIndex]?.similarity === 'identical'
            ? { ...section, includeInExport: false }
            : section,
        )
        .filter(
          (_, sectionIndex) =>
            existingMatches[sectionIndex]?.similarity !== 'identical' ||
            importAnywaySectionIndexes.has(sectionIndex),
        ),
    }),
    [basePreparedImport, existingMatches, importAnywaySectionIndexes],
  );
  const summary = useMemo(
    () =>
      buildManuscriptImportSummary({
        preparedImport,
        inlineEquationCount: document.stats?.equationCount ?? 0,
      }),
    [document.stats?.equationCount, preparedImport],
  );
  const { commitImport, rollbackImport, isCommitting, failed, createdCounts } =
    useManuscriptImportCommit({
      manuscriptId: options.manuscriptId,
      existingSectionCount: options.existingSectionCount,
      existingReferences: options.existingReferences,
    });

  const { addAutomaticSavePoint, readPaperForHistory } =
    useAutomaticSavePoint();

  useEffect(() => {
    registerCommitState(isCommitting);
    return () => registerCommitState(false);
  }, [isCommitting, registerCommitState]);

  const updateSection = (
    sectionIndex: number,
    update: Partial<ImportedSectionDraft>,
  ) => {
    setDocument((current) => ({
      ...current,
      sections: current.sections.map((section, currentIndex) =>
        currentIndex === sectionIndex ? { ...section, ...update } : section,
      ),
    }));
  };

  const setImportAnyway = (sectionIndex: number, importAnyway: boolean) => {
    setImportAnywaySectionIndexes((current) => {
      const next = new Set(current);
      if (importAnyway) next.add(sectionIndex);
      else next.delete(sectionIndex);
      return next;
    });
  };

  const { record: manuscript, loading: isLoadingPaperDetails } =
    useFindOneRecord({
      objectNameSingular: 'manuscript',
      objectRecordId: options.manuscriptId,
      recordGqlFields: PAPER_DETAIL_GQL_FIELDS,
    });
  const paperDetails: PaperDetails = manuscript ?? {};
  const documentDetails = paperDetailsFromDocument(document);
  const replacedPaperDetails = listReplacedPaperDetails(
    paperDetails,
    documentDetails,
  );

  const confirmImport = async () => {
    const detailsUpdate = replacesPaperDetails
      ? documentDetails
      : withoutReplacedPaperDetails(paperDetails, documentDetails);
    const updatedDetails: PaperDetails = { ...paperDetails, ...detailsUpdate };
    const submissionTransposeUpdate =
      transposeDeclarations && options.targetJournal !== undefined
        ? buildSubmissionTransposeUpdate({
            sections: preparedImport.sections,
            template: options.targetJournal,
            manuscript: {
              competingInterests: textOrNull(updatedDetails.competingInterests),
              submissionExtras: textOrNull(updatedDetails.submissionExtras),
            },
          })
        : undefined;
    const { manuscriptId } = options;
    await addAutomaticSavePoint(
      manuscriptId,
      await readPaperForHistory(manuscriptId),
      'BEFORE_IMPORT',
      `Before importing “${sourceName}”`,
    );
    const succeeded = await commitImport(preparedImport, {
      ...detailsUpdate,
      ...submissionTransposeUpdate,
    });
    if (succeeded) {
      await addAutomaticSavePoint(
        manuscriptId,
        await readPaperForHistory(manuscriptId),
        'AFTER_IMPORT',
        `Imported “${sourceName}”`,
      );
    }
    options.onChanged();
    if (succeeded) onClose();
  };

  return {
    document,
    preparedImport,
    isLoadingPaperDetails,
    replacedPaperDetails,
    replacesPaperDetails,
    setReplacesPaperDetails,
    summary,
    existingMatches,
    importAnywaySectionIndexes,
    transposeDeclarations,
    setTransposeDeclarations,
    updateSection,
    setImportAnyway,
    confirmImport,
    rollbackImport,
    isCommitting,
    failed,
    createdCounts,
  };
};
