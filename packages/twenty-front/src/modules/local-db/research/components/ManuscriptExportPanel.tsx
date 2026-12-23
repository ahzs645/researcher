import { styled } from '@linaria/react';
import { useMemo, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ManuscriptExportActionsCard } from '@/local-db/research/components/composer/export/ManuscriptExportActionsCard';
import { ManuscriptExportStyleCard } from '@/local-db/research/components/composer/export/ManuscriptExportStyleCard';
import { usePaperComments } from '@/local-db/research/components/composer/word-review/usePaperComments';
import { useAutomaticSavePoint } from '@/local-db/research/components/composer/history/useAutomaticSavePoint';
import { useManuscriptCitationPreparation } from '@/local-db/research/components/composer/export/useManuscriptCitationPreparation';
import { ManuscriptJournalFormatCard } from '@/local-db/research/components/composer/export/ManuscriptJournalFormatCard';
import { isResearchHistoryAvailable } from '@/local-db/research/history/researchHistoryWorkspace';
import { useManuscriptFigureChecks } from '@/local-db/research/hooks/useManuscriptFigureChecks';
import { StyledDataNotice } from '@/local-db/research/linked-data/components/paperDataStyles';
import {
  buildManuscriptBundle,
  type ManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  citationFormattingFailed,
  describeCitationProvenance,
  type ManuscriptCitationProvenance,
} from '@/local-db/research/manuscript/manuscriptCitationProvenance';
import {
  citationStyleKeyFromStyle,
  CITATION_MODE_SETTING_KEYS,
  type CitationModeStyleSettings,
  type ManuscriptExportStyleOverrides,
  serializeManuscriptExportStyleOverrides,
  withCitationStyle,
  withCitationModeSetting,
} from '@/local-db/research/manuscript/manuscriptExportStyleOverrides';
import {
  downloadExportFile,
  getManuscriptExporters,
  type ExportFile,
} from '@/local-db/research/manuscript/manuscriptExport';
import { type PortableManuscriptSource } from '@/local-db/research/manuscript/manuscriptPortableManifest';
import {
  type SubmissionCheckTarget,
  type SubmissionMaterials,
  validateSubmission,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import {
  createPortableResearchPackage,
  createSubmissionPackage,
} from '@/local-db/research/manuscript/manuscriptSubmissionPackage';
import { prepareWordFile } from '@/local-db/research/word-review/wordReviewWorkspace';
import {
  portableSourceFromRecords,
  preparePaperZipExport,
} from '@/local-db/research/workspace-archive/paperZipExport';
import { getWorkspaceStores } from '@/local-db/research/workspace-archive/workspaceBackup';
import { JournalPackageCard } from '@/local-db/research/submission/components/JournalPackageCard';
import { journalPackageOf } from '@/local-db/research/submission/journalPackage';
import { type PackageManuscript } from '@/local-db/research/submission/packageDetails';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';

type JournalOption = { id: string; name: string };

type ManuscriptExportPanelProps = {
  bundle: ManuscriptBundle;
  journals: JournalOption[];
  selectedJournalId: string | null;
  onSelectJournal: (journalId: string) => void;
  initialStyleOverrides: ManuscriptExportStyleOverrides;
  onSaveStyleOverrides: (
    overrides: ManuscriptExportStyleOverrides,
  ) => Promise<void>;
  materials: SubmissionMaterials;
  // What a journal with a package of its own needs to know about the paper.
  packageManuscript?: PackageManuscript;
  portableSource: PortableManuscriptSource;
  onNavigateToFix?: (target: SubmissionCheckTarget, sectionId?: string) => void;
};

const StyledPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
`;

const SAVE_SOURCE = 'export-settings';
const WORD_EXPORTER_ID = 'blocknote-docx';

// For the history of the paper. The document itself never says it.
const describeGroupsOff = ({ paperText }: ManuscriptBundle): string => {
  const names = paperText.switchedOffGroups.map(({ name }) => `“${name}”`);
  return names.length === 0 ? '' : `, without ${names.join(', ')}`;
};

export const ManuscriptExportPanel = ({
  bundle,
  journals,
  selectedJournalId,
  onSelectJournal,
  initialStyleOverrides,
  onSaveStyleOverrides,
  materials,
  packageManuscript,
  portableSource,
  onNavigateToFix,
}: ManuscriptExportPanelProps) => {
  const {
    enqueueSuccessSnackBar,
    enqueueErrorSnackBar,
    enqueueWarningSnackBar,
  } = useSnackBar();
  const { markUnsaved, trackSave } = useManuscriptSaveStatus();
  const { addAutomaticSavePoint, readPaperForHistory } =
    useAutomaticSavePoint();
  const [activeExportId, setActiveExportId] = useState<string | null>(null);
  const [includesHistory, setIncludesHistory] = useState(false);
  const [includesWordComments, setIncludesWordComments] = useState(false);
  const [includesZipComments, setIncludesZipComments] = useState(false);
  const [includesReviews, setIncludesReviews] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [styleOverrides, setStyleOverrides] =
    useState<ManuscriptExportStyleOverrides>(initialStyleOverrides);
  const sourceBundle = useMemo(
    () =>
      buildManuscriptBundle({
        ...bundle.sourceInput,
        style: { ...bundle.style, ...styleOverrides },
      }),
    [bundle, styleOverrides],
  );
  const {
    bundle: exportBundle,
    isPreparing,
    preparationError,
    retry: retryCitationFormatting,
  } = useManuscriptCitationPreparation(sourceBundle);
  const effectiveStyle = sourceBundle.style;
  const citationStyleKey = citationStyleKeyFromStyle(effectiveStyle);
  const exporters = getManuscriptExporters();
  const figureChecks = useManuscriptFigureChecks(sourceBundle);
  const readiness = validateSubmission(exportBundle, materials, figureChecks);
  const exportBlocked = isPreparing || preparationError !== null;
  const { submissionPackage, profileKey } = effectiveStyle;
  const packageDefinition = useMemo(
    () => journalPackageOf({ submissionPackage, profileKey }),
    [submissionPackage, profileKey],
  );
  const journalPackage =
    packageDefinition === null || packageManuscript === undefined
      ? null
      : { definition: packageDefinition, manuscript: packageManuscript };
  const notifyExport = (
    message: string,
    provenance: ManuscriptCitationProvenance,
  ) => {
    if (citationFormattingFailed(provenance)) {
      enqueueWarningSnackBar({
        message: `${message}. ${describeCitationProvenance(provenance)}`,
      });
    } else {
      enqueueSuccessSnackBar({ message });
    }
  };

  const manuscriptId = bundle.sourceInput.manuscript.id;
  const comments = usePaperComments(manuscriptId);
  const hasUnsavedSettings =
    serializeManuscriptExportStyleOverrides(styleOverrides) !==
    serializeManuscriptExportStyleOverrides(initialStyleOverrides);

  // From the stored records where there are any: they have the ids that let a
  // later import update this paper, and every field.
  const readStoredPaperForZip = async () => {
    if (!isResearchHistoryAvailable()) return null;
    const stored = await preparePaperZipExport({
      ...getWorkspaceStores(),
      manuscriptId,
      // Save points hold them, so with the history they are in the ZIP anyway.
      includesComments:
        comments.length > 0 && (includesZipComments || includesHistory),
    });
    const { records } = stored.source;
    if (!hasUnsavedSettings || records === undefined) return stored;
    return {
      ...stored,
      source: portableSourceFromRecords({
        ...records,
        manuscript: {
          ...records.manuscript,
          exportStyleOverrides:
            serializeManuscriptExportStyleOverrides(styleOverrides),
        },
      }),
    };
  };

  // Reads the paper when an export starts, and gives back what adds that exact
  // version to the history once the file is made.
  const startExportSavePoint = async () => {
    const paperRecords = await readPaperForHistory(manuscriptId);
    return async (
      label: string,
    ): Promise<{ note: string; savePointId?: string }> => {
      const result = await addAutomaticSavePoint(
        manuscriptId,
        paperRecords,
        'EXPORT',
        `Exported as ${label}${describeGroupsOff(sourceBundle)}${hasUnsavedSettings ? ', with export settings that were not saved' : ''}`,
      );
      if (result === null) return { note: '' };
      return {
        note:
          result.status === 'CREATED'
            ? '. This version is now in History'
            : '. Nothing changed since the last save point in History',
        savePointId: result.savePoint.id,
      };
    };
  };

  const updateStyleOverrides = (updates: ManuscriptExportStyleOverrides) => {
    markUnsaved(SAVE_SOURCE);
    setStyleOverrides((current) => {
      let next = { ...current, ...updates };
      for (const key of CITATION_MODE_SETTING_KEYS) {
        const value = updates[key];
        if (typeof value !== 'string') continue;
        next = withCitationModeSetting(next, citationStyleKey, {
          [key]: value,
        } as CitationModeStyleSettings);
      }
      return next;
    });
  };

  const changeCitationStyle = async (nextStyleKey: string) => {
    if (isSavingSettings || nextStyleKey === citationStyleKey) return;
    const previous = styleOverrides;
    const next = withCitationStyle(previous, citationStyleKey, nextStyleKey);
    setStyleOverrides(next);
    setIsSavingSettings(true);
    try {
      await trackSave(() => onSaveStyleOverrides(next), SAVE_SOURCE);
      enqueueSuccessSnackBar({ message: 'Citation style updated' });
    } catch {
      setStyleOverrides(previous);
      enqueueErrorSnackBar({ message: 'Could not update citation style' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const saveStyleOverrides = async () => {
    if (isSavingSettings) return;
    setIsSavingSettings(true);
    try {
      await trackSave(() => onSaveStyleOverrides(styleOverrides), SAVE_SOURCE);
      enqueueSuccessSnackBar({ message: 'Export settings saved' });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save export settings' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const resetStyleOverrides = async () => {
    if (isSavingSettings) return;
    setIsSavingSettings(true);
    try {
      await trackSave(() => onSaveStyleOverrides({}), SAVE_SOURCE);
      setStyleOverrides({});
      enqueueSuccessSnackBar({ message: 'Journal defaults restored' });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not reset export settings' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Marks that nobody sees, to know every passage again when the file is
  // brought back with changes. Without them it can still be compared.
  const withReviewMarks = async (
    file: ExportFile,
    savePointId: string | undefined,
  ): Promise<ExportFile> => {
    if (!(file.content instanceof Blob)) return file;
    try {
      const { file: content, leftOutCommentCount } = await prepareWordFile({
        file: file.content,
        bundle: exportBundle,
        fileName: file.filename,
        savePointId,
        includesComments: includesWordComments,
      });
      if (leftOutCommentCount > 0) {
        enqueueWarningSnackBar({
          message: `${leftOutCommentCount} ${leftOutCommentCount === 1 ? 'comment is' : 'comments are'} not in the Word file: ${leftOutCommentCount === 1 ? 'it is' : 'they are'} about a part that is switched off.`,
        });
      }
      return { ...file, content };
    } catch {
      // Without its comments the file is not the one that was asked for.
      if (includesWordComments) {
        throw new Error('the comments could not be added');
      }
      enqueueWarningSnackBar({
        message:
          'The Word file is complete, but it could not be marked for its return. Changes made in it will be harder to match.',
      });
      return file;
    }
  };

  const runExport = async (exporterId: string) => {
    if (activeExportId !== null || exportBlocked) return;
    const exporter = exporters.find((candidate) => candidate.id === exporterId);
    if (exporter === undefined) return;
    setActiveExportId(exporterId);
    try {
      const addExportSavePoint = await startExportSavePoint();
      const files = await exporter.export(exportBundle);
      const { note, savePointId } = await addExportSavePoint(exporter.label);
      const isReturnable =
        exporterId === WORD_EXPORTER_ID && isResearchHistoryAvailable();
      for (const file of files) {
        downloadExportFile(
          isReturnable ? await withReviewMarks(file, savePointId) : file,
        );
      }
      notifyExport(
        `Exported ${files.length} file(s) via ${exporter.label}${note}`,
        files[0]?.citationProvenance ?? exportBundle.citationProvenance,
      );
    } catch (error) {
      enqueueErrorSnackBar({
        message: `Export via ${exporter.label} failed${
          error instanceof Error ? `: ${error.message}` : ''
        }`,
      });
    } finally {
      setActiveExportId(null);
    }
  };

  const runPortableResearchExport = async () => {
    if (activeExportId !== null || exportBlocked) return;
    setActiveExportId('portable-research');
    try {
      const addExportSavePoint = await startExportSavePoint();
      // Before the ZIP is made, because the ZIP names it: a later import finds
      // out from it what changed since.
      const { note: historyNote } = await addExportSavePoint(
        'a portable research ZIP',
      );
      const stored = await readStoredPaperForZip();
      const portablePackage = await createPortableResearchPackage(
        exportBundle,
        materials,
        stored?.source ?? portableSource,
        async (files) => {
          if (includesReviews) await stored?.addReviewFiles(files);
          if (includesHistory) await stored?.addHistoryFiles(files);
        },
      );
      downloadExportFile({
        filename: portablePackage.filename,
        mimeType: 'application/zip',
        content: portablePackage.blob,
      });
      notifyExport(
        `Portable research ZIP created with ${portablePackage.includedFiles.length} files${historyNote}`,
        portablePackage.citationProvenance,
      );
    } catch {
      enqueueErrorSnackBar({
        message: 'Could not create the portable research ZIP',
      });
    } finally {
      setActiveExportId(null);
    }
  };

  const runSubmissionPackageExport = async () => {
    if (activeExportId !== null || exportBlocked || !readiness.ready) return;
    setActiveExportId('submission-package');
    try {
      const addExportSavePoint = await startExportSavePoint();
      const submissionPackage = await createSubmissionPackage(
        exportBundle,
        materials,
        portableSource,
      );
      downloadExportFile({
        filename: submissionPackage.filename,
        mimeType: 'application/zip',
        content: submissionPackage.blob,
      });
      enqueueSuccessSnackBar({
        message: `Submission package created with ${submissionPackage.includedFiles.length} files${sourceBundle.paperText.switchedOffGroups.length > 0 ? ', without the portable copy, which would hold the parts that are off' : ''}${(await addExportSavePoint('a submission package')).note}`,
      });
    } catch (error) {
      enqueueErrorSnackBar({
        message:
          error instanceof Error
            ? error.message
            : 'Could not create the submission package',
      });
    } finally {
      setActiveExportId(null);
    }
  };

  return (
    <StyledPanel>
      {sourceBundle.paperText.switchedOffGroups.length > 0 ? (
        <StyledDataNotice role="status">
          This paper is exported{describeGroupsOff(sourceBundle).slice(1)}. The
          Optional parts tab lists what that leaves out.
        </StyledDataNotice>
      ) : null}
      <ManuscriptExportActionsCard
        activeExportId={activeExportId}
        isPreparing={isPreparing}
        preparationError={preparationError}
        onRetryCitationFormatting={retryCitationFormatting}
        exporters={exporters}
        readiness={readiness}
        warnings={exportBundle.warnings}
        onExport={(exporterId) => void runExport(exporterId)}
        onPortableResearchExport={() => void runPortableResearchExport()}
        historyOption={
          isResearchHistoryAvailable()
            ? { isIncluded: includesHistory, onChange: setIncludesHistory }
            : undefined
        }
        commentsOption={
          comments.length > 0
            ? {
                count: comments.length,
                word: {
                  isIncluded: includesWordComments,
                  onChange: setIncludesWordComments,
                },
                zip: {
                  isIncluded: includesZipComments,
                  onChange: setIncludesZipComments,
                },
              }
            : undefined
        }
        reviewsOption={
          isResearchHistoryAvailable()
            ? { isIncluded: includesReviews, onChange: setIncludesReviews }
            : undefined
        }
        onSubmissionPackageExport={
          journalPackage === null
            ? () => void runSubmissionPackageExport()
            : undefined
        }
        onNavigateToFix={onNavigateToFix}
      />
      {journalPackage === null ? null : (
        <JournalPackageCard
          key={selectedJournalId}
          bundle={exportBundle}
          manuscript={journalPackage.manuscript}
          materials={materials}
          definition={journalPackage.definition}
          isBlocked={exportBlocked || activeExportId !== null}
          onNavigateToFix={onNavigateToFix}
        />
      )}
      <ManuscriptJournalFormatCard
        citationStyleKey={citationStyleKey}
        hasStyleOverrides={Object.keys(styleOverrides).length > 0}
        isSavingSettings={isSavingSettings}
        journals={journals}
        selectedJournalId={selectedJournalId}
        onCitationStyleChange={(nextStyleKey) =>
          void changeCitationStyle(nextStyleKey)
        }
        onResetStyleOverrides={() => void resetStyleOverrides()}
        onSelectJournal={onSelectJournal}
      />
      <ManuscriptExportStyleCard
        bundle={exportBundle}
        hasUnsavedSettings={hasUnsavedSettings}
        isSavingSettings={isSavingSettings}
        style={effectiveStyle}
        styleOverrides={styleOverrides}
        onChange={updateStyleOverrides}
        onSave={() => void saveStyleOverrides()}
      />
    </StyledPanel>
  );
};
