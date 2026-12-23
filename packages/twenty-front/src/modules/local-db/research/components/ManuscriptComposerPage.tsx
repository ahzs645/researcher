import { styled } from '@linaria/react';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { AppPath } from 'twenty-shared/types';
import { getAppPath, isDefined } from 'twenty-shared/utils';
import { H1Title, IconListDetails } from 'twenty-ui/display';
import { Button, type SelectOption, TabButton } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useRefreshCount } from '@/local-db/research/components/composer/hooks/useHeldRecord';
import { addTwentyDataBridgeModeToPath } from '@/local-db/twenty-local/addTwentyDataBridgeModeToPath';
import { ManuscriptExportTab } from '@/local-db/research/components/composer/ManuscriptExportTab';
import { ManuscriptHistoryTab } from '@/local-db/research/components/composer/history/ManuscriptHistoryTab';
import { ManuscriptListLanding } from '@/local-db/research/components/composer/ManuscriptListLanding';
import { ManuscriptImportWizardRoot } from '@/local-db/research/import-wizard/components/ManuscriptImportWizardRoot';
import { useImportAsNewManuscript } from '@/local-db/research/import-wizard/hooks/useImportAsNewManuscript';
import {
  MANUSCRIPT_OBJECT_NAME_PLURAL,
  MANUSCRIPT_OBJECT_NAME_SINGULAR,
} from '@/local-db/research/manuscriptComposerRoute';
import { resolveManuscriptTableStyle } from '@/local-db/research/manuscript/manuscriptTableStyleOptions';
import { type SubmissionCheckTarget } from '@/local-db/research/manuscript/manuscriptSubmission';
import { ManuscriptFiguresTab } from '@/local-db/research/components/composer/ManuscriptFiguresTab';
import { ManuscriptReferencesTab } from '@/local-db/research/components/composer/ManuscriptReferencesTab';
import { ManuscriptStorageStatus } from '@/local-db/research/components/composer/ManuscriptStorageStatus';
import { ManuscriptSubmissionTab } from '@/local-db/research/components/composer/ManuscriptSubmissionTab';
import { ManuscriptTitlePageTab } from '@/local-db/research/components/composer/ManuscriptTitlePageTab';
import {
  type ManuscriptComposerTab,
  manuscriptComposerTabState,
  normalizeManuscriptComposerTab,
} from '@/local-db/research/components/composer/manuscriptComposerTabState';
import { ManuscriptWriteTab } from '@/local-db/research/components/composer/ManuscriptWriteTab';
import { useManuscriptComposer } from '@/local-db/research/components/composer/useManuscriptComposer';
import { Select } from '@/ui/input/components/Select';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import {
  ManuscriptSaveStatusProvider,
  useManuscriptSaveState,
  useManuscriptSaveStatus,
} from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { WorkspaceBackupLink } from '@/local-db/research/workspace-backup/components/WorkspaceBackupLink';
import { useImportNotice } from '@/local-db/research/workspace-backup/hooks/useImportNotice';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';

const COMPOSER_TABS: Array<{
  id: ManuscriptComposerTab;
  title: string;
}> = [
  { id: 'write', title: 'Write' },
  { id: 'titlePage', title: 'Front matter' },
  { id: 'figures', title: 'Assets' },
  { id: 'references', title: 'References' },
  { id: 'submission', title: 'Prepare submission' },
  { id: 'export', title: 'Export' },
  { id: 'history', title: 'History' },
];

// The Manuscripts object list is the door into the composer, so both the
// "All manuscripts" escape hatch and the per-paper "Record details" link go
// back to the CRM surface rather than to a second, composer-local list.
// Resolved per render, not at module scope: the bridge mode is only known once
// the app has booted.
const buildManuscriptsIndexPath = () =>
  addTwentyDataBridgeModeToPath(
    getAppPath(AppPath.RecordIndexPage, {
      objectNamePlural: MANUSCRIPT_OBJECT_NAME_PLURAL,
    }),
  );

const buildManuscriptRecordPath = (manuscriptId: string) =>
  addTwentyDataBridgeModeToPath(
    getAppPath(AppPath.RecordShowPage, {
      objectNameSingular: MANUSCRIPT_OBJECT_NAME_SINGULAR,
      objectRecordId: manuscriptId,
    }),
  );

const StyledPage = styled.div`
  box-sizing: border-box;
  display: flex;
  height: 100%;
  justify-content: center;
  min-height: 0;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[6]};
  /* Expanding an outline group changes the page's height. Without a reserved
     gutter the scrollbar appearing narrows this container, which reflows the
     whole write grid — outline column included. */
  scrollbar-gutter: stable;
  width: 100%;
`;

const StyledContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  max-width: 1180px;
  width: 100%;
`;

const StyledHeader = styled.div`
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[4]};
  justify-content: space-between;

  & h2 {
    margin-bottom: 0;
  }
`;

const StyledHeaderActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledTabBar = styled.div`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  min-height: 40px;
  overflow-x: auto;
  user-select: none;
`;

const StyledMeta = styled.span`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
`;

const StyledSaveStatus = styled.span`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.xs};
  white-space: nowrap;
`;

const StyledTabPanel = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const ManuscriptComposerPageContent = () => {
  const [manuscriptComposerTab, setManuscriptComposerTab] = useAtomState(
    manuscriptComposerTabState,
  );
  const activeManuscriptComposerTab = normalizeManuscriptComposerTab(
    manuscriptComposerTab,
  );
  const composer = useManuscriptComposer();
  useImportNotice();
  const { enqueueSuccessSnackBar, enqueueErrorSnackBar } = useSnackBar();
  const { enqueueDialog } = useDialogManager();
  const [isRestoring, setIsRestoring] = useState(false);
  const saveState = useManuscriptSaveState();
  const { discard, flush, getBlocker, retry } = useManuscriptSaveStatus();
  const reportFailure = (action: Promise<unknown>, message: string) =>
    void action.catch(() => enqueueErrorSnackBar({ message }));
  const { isImportingNewManuscript, startImportAsNewManuscript } =
    useImportAsNewManuscript({
      onImported: composer.selectManuscript,
      onManuscriptsChanged: () => void composer.refetchImportedRecords(),
    });
  const manuscriptOptions: SelectOption<string>[] = composer.manuscripts.map(
    (manuscript) => ({
      value: manuscript.id,
      label: manuscript.name ?? 'Untitled manuscript',
    }),
  );

  useEffect(() => {
    if (activeManuscriptComposerTab !== manuscriptComposerTab) {
      setManuscriptComposerTab('write');
    }
  }, [
    activeManuscriptComposerTab,
    manuscriptComposerTab,
    setManuscriptComposerTab,
  ]);

  const guardUnsavedNavigation = (navigate: () => void) => {
    // Takes a moment. An editor opened before it ends would hold the old text.
    if (isRestoring) return;
    // Editors save by themselves; only what still needs a decision asks.
    void flush();
    const blocker = getBlocker();
    if (blocker === null) {
      navigate();
      return;
    }
    enqueueDialog({
      title: blocker === 'failed' ? 'Save failed' : 'Unsaved changes',
      message:
        blocker === 'failed'
          ? 'Retry the failed save or discard the local changes before leaving this view.'
          : 'These changes have not been saved. Discard them and continue?',
      buttons: [
        { title: 'Stay' },
        ...(blocker === 'failed'
          ? [{ title: 'Retry save', onClick: () => void retry() }]
          : []),
        {
          title: 'Discard changes',
          accent: 'danger',
          role: 'confirm',
          onClick: () => {
            discard();
            navigate();
          },
        },
      ],
    });
  };

  // Links out of the composer, and the browser's back button.
  const navigateTo = useNavigate();
  const leaving = useBlocker(({ currentLocation, nextLocation }) => {
    if (currentLocation.pathname === nextLocation.pathname) return false;
    void flush();
    return getBlocker() !== null;
  });

  useEffect(() => {
    if (leaving.state !== 'blocked') return;
    const { location, reset } = leaving;
    reset();
    guardUnsavedNavigation(() => void navigateTo(location));
    // The question belongs to one attempt to leave, not to each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving.state]);

  const selectComposerTab = (tab: ManuscriptComposerTab) =>
    guardUnsavedNavigation(() => setManuscriptComposerTab(tab));

  // Forms that hold a copy of the paper open again when it changed elsewhere.
  const refreshCount = useRefreshCount(
    isDefined(composer.manuscript) ? [composer.manuscript.id] : [],
  );

  // Nothing selected yet: list the papers instead of guessing which one to open.
  if (!isDefined(composer.manuscript)) {
    return (
      <StyledPage>
        <StyledContent>
          <StyledHeader>
            <H1Title title="Compose" />
            <StyledHeaderActions>
              <WorkspaceBackupLink />
              <Button
                title="Create blank manuscript"
                variant="secondary"
                size="small"
                onClick={() =>
                  reportFailure(
                    composer.createBlankManuscript(),
                    'Could not create a manuscript',
                  )
                }
              />
              <Button
                title="Import as new manuscript…"
                variant="primary"
                accent="blue"
                size="small"
                disabled={isImportingNewManuscript}
                onClick={() => {
                  void startImportAsNewManuscript();
                }}
              />
            </StyledHeaderActions>
          </StyledHeader>
          {composer.manuscripts.length === 0 ? (
            <StyledMeta>
              No manuscripts yet — import a document or portable research ZIP,
              or create one under Work › Manuscripts.
            </StyledMeta>
          ) : (
            <>
              <StyledMeta>
                Select a manuscript to open in the composer.
              </StyledMeta>
              <ManuscriptListLanding
                manuscripts={composer.manuscripts}
                sections={composer.allSections}
                onOpen={composer.selectManuscript}
              />
            </>
          )}
          <ManuscriptImportWizardRoot />
        </StyledContent>
      </StyledPage>
    );
  }

  const manuscript = composer.manuscript;
  const linkedJournal = composer.journals.find(
    (journal) => journal.id === manuscript.targetJournal?.id,
  );
  // The Export tab falls back to the first journal when none is linked; the
  // submission checklist must resolve the SAME effective journal or the two
  // tabs contradict each other.
  const effectiveJournal =
    linkedJournal ??
    composer.journals.find((journal) => journal.id === composer.journalId);
  const exportTableStyle = resolveManuscriptTableStyle(
    composer.effectiveStyle.tableStyle,
  );
  const selectRelatedSection = (sectionId: string) => {
    const targetTab =
      composer.sections.find((section) => section.id === sectionId)
        ?.placement === 'FRONT_MATTER'
        ? 'titlePage'
        : 'write';
    guardUnsavedNavigation(() => {
      composer.selectSection(sectionId);
      setManuscriptComposerTab(targetTab);
    });
  };
  const navigateToSubmissionFix = (target: SubmissionCheckTarget) => {
    selectComposerTab(target);
  };
  const handleComposerTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    const lastIndex = COMPOSER_TABS.length - 1;
    const nextIndex =
      event.key === 'ArrowRight'
        ? currentIndex === lastIndex
          ? 0
          : currentIndex + 1
        : event.key === 'ArrowLeft'
          ? currentIndex === 0
            ? lastIndex
            : currentIndex - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? lastIndex
              : null;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = COMPOSER_TABS[nextIndex];
    guardUnsavedNavigation(() => {
      setManuscriptComposerTab(nextTab.id);
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLButtonElement>(
            `#tab-composer-${nextTab.id} button`,
          )
          ?.focus();
      });
    });
  };

  return (
    <StyledPage>
      <StyledContent>
        <StyledHeader>
          <H1Title title="Compose" />
          <StyledHeaderActions>
            <WorkspaceBackupLink />
            <StyledSaveStatus role="status" aria-live="polite">
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'unsaved'
                  ? 'Unsaved changes'
                  : saveState === 'failed'
                    ? 'Save failed'
                    : 'Saved'}
            </StyledSaveStatus>
            {saveState === 'failed' ? (
              <Button
                title="Retry save"
                variant="secondary"
                size="small"
                onClick={() => void retry()}
              />
            ) : null}
            <Button
              title="All manuscripts"
              variant="secondary"
              size="small"
              to={buildManuscriptsIndexPath()}
            />
            <Button
              title="Record details"
              Icon={IconListDetails}
              variant="secondary"
              size="small"
              to={buildManuscriptRecordPath(manuscript.id)}
            />
            <Button
              title="Duplicate"
              variant="secondary"
              size="small"
              disabled={composer.isDuplicating || isRestoring}
              onClick={() =>
                void composer
                  .duplicateCurrentManuscript()
                  .then(() =>
                    enqueueSuccessSnackBar({
                      message: 'Created a complete manuscript copy',
                    }),
                  )
                  .catch(() =>
                    enqueueErrorSnackBar({
                      message: 'Could not duplicate manuscript',
                    }),
                  )
              }
            />
            <Select
              dropdownId="compose-manuscript-select"
              options={manuscriptOptions}
              value={manuscript.id}
              onChange={(manuscriptId) =>
                guardUnsavedNavigation(() =>
                  composer.selectManuscript(manuscriptId),
                )
              }
            />
          </StyledHeaderActions>
        </StyledHeader>

        <StyledTabBar role="tablist" aria-label="Manuscript composer">
          {COMPOSER_TABS.map((tab, index) => (
            <TabButton
              key={tab.id}
              id={`composer-${tab.id}`}
              title={tab.title}
              active={activeManuscriptComposerTab === tab.id}
              role="tab"
              ariaSelected={activeManuscriptComposerTab === tab.id}
              ariaControls={`composer-${tab.id}-panel`}
              tabIndex={activeManuscriptComposerTab === tab.id ? 0 : -1}
              onKeyDown={(event) => handleComposerTabKeyDown(event, index)}
              onClick={() => selectComposerTab(tab.id)}
            />
          ))}
        </StyledTabBar>

        <StyledTabPanel
          role="tabpanel"
          id={`composer-${activeManuscriptComposerTab}-panel`}
          aria-labelledby={`tab-composer-${activeManuscriptComposerTab}`}
        >
          {activeManuscriptComposerTab === 'write' ? (
            <ManuscriptWriteTab
              manuscriptId={manuscript.id}
              manuscriptName={manuscript.name}
              sections={composer.sections}
              figures={composer.figures}
              references={composer.references}
              selectedSection={composer.selectedSection}
              style={composer.effectiveStyle}
              exportTableStyle={exportTableStyle}
              targetJournal={linkedJournal}
              submissionExtras={manuscript.submissionExtras}
              competingInterests={manuscript.competingInterests}
              onEditFrontMatter={() => setManuscriptComposerTab('titlePage')}
              onSelectSection={composer.selectSection}
              onChangeSectionPlacement={(sectionId, placement) =>
                reportFailure(
                  composer.changeSectionPlacement(sectionId, placement),
                  'Could not move section',
                )
              }
              onPersistSection={composer.persistSection}
              onPersistSectionError={() =>
                enqueueErrorSnackBar({
                  message: 'Could not save section changes',
                })
              }
              onAddSection={(draft) =>
                reportFailure(
                  composer.addSection(draft),
                  'Could not add section',
                )
              }
              onScaffoldSections={() =>
                reportFailure(
                  composer.scaffoldSections(),
                  'Could not add the standard sections',
                )
              }
              missingScaffold={composer.missingScaffold}
              onSectionMetadataChanged={() =>
                void composer.refetchSectionsAndFigures()
              }
              onImported={() => void composer.refetchImportedRecords()}
              onDeleteDuplicateSections={composer.deleteSections}
              onDeleteSection={composer.deleteSection}
              onDuplicateSection={composer.duplicateSection}
              onReorderSection={(sourceId, targetId) =>
                reportFailure(
                  composer.reorderSection(sourceId, targetId),
                  'Could not reorder section',
                )
              }
            />
          ) : null}

          {activeManuscriptComposerTab === 'figures' ? (
            <ManuscriptFiguresTab
              manuscriptId={manuscript.id}
              figures={composer.figures}
              sections={composer.sections}
              style={composer.effectiveStyle}
              onChanged={() => void composer.refetchSectionsAndFigures()}
              onSelectSection={selectRelatedSection}
              onFigureStyleChange={composer.saveFigureStyle}
            />
          ) : null}

          {activeManuscriptComposerTab === 'titlePage' ? (
            <ManuscriptTitlePageTab
              key={`${manuscript.id}-${composer.sections.find((section) => section.sectionType === 'KEYWORDS')?.id ?? 'no-keywords'}-${refreshCount}`}
              manuscript={manuscript}
              sections={composer.sections}
              figures={composer.figures}
              references={composer.references}
              selectedSectionId={composer.selectedSection?.id}
              style={composer.effectiveStyle}
              onSave={composer.saveTitlePageDetails}
              onAddKeywordsSection={composer.addKeywordsSection}
              onChangeSectionIncludeInExport={
                composer.changeSectionIncludeInExport
              }
              onChangeSectionPlacement={composer.changeSectionPlacement}
              onDeleteSection={composer.deleteSection}
              onPersistSection={composer.persistSectionById}
            />
          ) : null}

          {activeManuscriptComposerTab === 'references' ? (
            <ManuscriptReferencesTab
              manuscriptId={manuscript.id}
              sections={composer.sections}
              figures={composer.figures}
              references={composer.references}
              onChanged={() => void composer.refetchReferences()}
              style={composer.effectiveStyle}
              onApplyCitationLinks={composer.persistCitationLinkedSections}
              onDeleteReferences={composer.deleteReferences}
              onMergeDuplicateReferences={composer.mergeDuplicateReferences}
              onUpdateReference={composer.updateReference}
              onSelectSection={selectRelatedSection}
              onGoToExport={() => setManuscriptComposerTab('export')}
            />
          ) : null}

          {activeManuscriptComposerTab === 'submission' ? (
            <ManuscriptSubmissionTab
              key={refreshCount}
              manuscript={manuscript}
              template={effectiveJournal}
              isExplicitTarget={isDefined(linkedJournal)}
              onConfirmTargetJournal={() =>
                isDefined(effectiveJournal)
                  ? composer.selectJournal(effectiveJournal.id)
                  : Promise.reject(new Error('No journal is available'))
              }
              sections={composer.sections}
              onSave={composer.saveSubmissionDetails}
              onSaveTracking={composer.saveSubmissionTracking}
              onPickTargetJournal={() => setManuscriptComposerTab('export')}
              onSaveRequirementValues={(values) =>
                composer.saveSubmissionRequirementValues(
                  values,
                  effectiveJournal,
                )
              }
              onSaveRequirements={(requirements) =>
                composer.saveJournalSubmissionRequirements(
                  requirements,
                  effectiveJournal,
                )
              }
              onKeepJournalValue={(key, value) =>
                composer.keepJournalSubmissionValue(
                  key,
                  value,
                  effectiveJournal,
                )
              }
            />
          ) : null}

          {activeManuscriptComposerTab === 'export' &&
          isDefined(composer.bundle) &&
          isDefined(composer.portableSource) ? (
            <ManuscriptExportTab
              key={refreshCount}
              manuscript={manuscript}
              bundle={composer.bundle}
              portableSource={composer.portableSource}
              journals={composer.journals}
              selectedJournalId={composer.journalId}
              style={composer.effectiveStyle}
              styleOverrides={composer.styleOverrides}
              onSelectJournal={composer.selectJournal}
              onSaveStyleOverrides={composer.saveStyleOverrides}
              onNavigateToFix={navigateToSubmissionFix}
            />
          ) : null}

          {activeManuscriptComposerTab === 'history' ? (
            <ManuscriptHistoryTab
              manuscriptId={manuscript.id}
              onRestored={composer.reloadRestoredManuscript}
              onRestoringChange={setIsRestoring}
            />
          ) : null}
        </StyledTabPanel>
        <ManuscriptStorageStatus />
      </StyledContent>
    </StyledPage>
  );
};

export const ManuscriptComposerPage = () => (
  <ManuscriptSaveStatusProvider>
    <ManuscriptComposerPageContent />
  </ManuscriptSaveStatusProvider>
);
