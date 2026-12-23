import { styled } from '@linaria/react';
import { useEffect, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { AppPath } from 'twenty-shared/types';
import { getAppPath, isDefined } from 'twenty-shared/utils';
import { IconDotsVertical, IconSwitchHorizontal } from 'twenty-ui/display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { StyledResearchActionBar } from '@/local-db/research/components/interface/ResearchActionBar';
import { ResearchSidePanelLayout } from '@/local-db/research/components/interface/ResearchSidePanelLayout';
import { useIsMobile } from '@/ui/utilities/responsive/hooks/useIsMobile';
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
import { ManuscriptDataTab } from '@/local-db/research/linked-data/components/ManuscriptDataTab';
import { PaperDataProvider } from '@/local-db/research/linked-data/components/PaperDataContext';
import { ManuscriptOptionalTab } from '@/local-db/research/optional-passages/components/ManuscriptOptionalTab';
import { ResearchDialogFocusEffect } from '@/local-db/research/components/interface/ResearchDialogFocusEffect';
import { ResearchEmptyState } from '@/local-db/research/components/interface/ResearchEmptyState';
import { ResearchMenu } from '@/local-db/research/components/interface/ResearchMenu';
import { ResearchPageHeader } from '@/local-db/research/components/interface/ResearchPageHeader';
import {
  ResearchStatus,
  type ResearchStatusKind,
} from '@/local-db/research/components/interface/ResearchStatus';
import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import {
  type ResearchTab,
  ResearchTabBar,
} from '@/local-db/research/components/interface/ResearchTabBar';
import { resolveManuscriptTableStyle } from '@/local-db/research/manuscript/manuscriptTableStyleOptions';
import { type SubmissionCheckTarget } from '@/local-db/research/manuscript/manuscriptSubmission';
import { ManuscriptFiguresTab } from '@/local-db/research/components/composer/ManuscriptFiguresTab';
import { ManuscriptReferencesTab } from '@/local-db/research/components/composer/ManuscriptReferencesTab';
import { ManuscriptStorageStatus } from '@/local-db/research/components/composer/ManuscriptStorageStatus';
import { ManuscriptSubmissionTab } from '@/local-db/research/components/composer/ManuscriptSubmissionTab';
import { ManuscriptTitlePageTab } from '@/local-db/research/components/composer/ManuscriptTitlePageTab';
import { ManuscriptWordReviewTab } from '@/local-db/research/components/composer/word-review/ManuscriptWordReviewTab';
import {
  type ManuscriptComposerTab,
  manuscriptComposerTabState,
  normalizeManuscriptComposerTab,
} from '@/local-db/research/components/composer/manuscriptComposerTabState';
import { RevisionsTab } from '@/local-db/research/revisions/components/RevisionsTab';
import { AuthorDetailsCard } from '@/local-db/research/submission/components/AuthorDetailsCard';
import { SubmissionPreparation } from '@/local-db/research/submission/components/SubmissionPreparation';
import { ManuscriptWriteTab } from '@/local-db/research/components/composer/ManuscriptWriteTab';
import { useManuscriptComposer } from '@/local-db/research/components/composer/useManuscriptComposer';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import {
  ManuscriptSaveStatusProvider,
  useManuscriptSaveState,
  useManuscriptSaveStatus,
} from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { type ManuscriptSaveState } from '@/local-db/research/components/composer/manuscriptSaveStatusStore';
import { WorkspaceBackupLink } from '@/local-db/research/workspace-backup/components/WorkspaceBackupLink';
import { useImportNotice } from '@/local-db/research/workspace-backup/hooks/useImportNotice';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';

// In groups, so a new screen joins the ones it belongs with: what is in the
// paper, what goes out, and what is kept.
const COMPOSER_TABS: ResearchTab<ManuscriptComposerTab>[] = [
  { id: 'write', title: 'Write', group: 'paper' },
  { id: 'titlePage', title: 'Front matter', group: 'paper' },
  { id: 'figures', title: 'Assets', group: 'paper' },
  { id: 'references', title: 'References', group: 'paper' },
  { id: 'data', title: 'Data', group: 'paper' },
  { id: 'optional', title: 'Optional parts', group: 'paper' },
  { id: 'wordReview', title: 'Word review', group: 'paper' },
  { id: 'submission', title: 'Prepare submission', group: 'send' },
  { id: 'export', title: 'Export', group: 'send' },
  { id: 'revisions', title: 'Revisions', group: 'send' },
  { id: 'history', title: 'History', group: 'keep' },
];

const COMPOSER_TAB_GROUP_NAMES = { paper: 'Paper', send: 'Send', keep: 'Keep' };

const SAVE_STATUS: Record<
  ManuscriptSaveState,
  { kind: ResearchStatusKind; text: string }
> = {
  saving: { kind: 'busy', text: 'Saving…' },
  unsaved: { kind: 'note', text: 'Unsaved changes' },
  failed: { kind: 'problem', text: 'Save failed' },
  saved: { kind: 'good', text: 'Saved' },
};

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

  @media (max-width: 600px) {
    padding: ${themeCssVariables.spacing[3]};
  }
`;

const StyledContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  max-width: 1180px;
  width: 100%;
`;

const StyledTabPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
`;

const ManuscriptComposerPageContent = () => {
  const [manuscriptComposerTab, setManuscriptComposerTab] = useAtomState(
    manuscriptComposerTabState,
  );
  const activeManuscriptComposerTab = normalizeManuscriptComposerTab(
    manuscriptComposerTab,
  );
  const isMobile = useIsMobile();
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

  const selectComposerTab = (
    tab: ManuscriptComposerTab,
    options?: { onSelected: () => void },
  ) =>
    guardUnsavedNavigation(() => {
      setManuscriptComposerTab(tab);
      options?.onSelected();
    });

  // Forms that hold a copy of the paper open again when it changed elsewhere.
  const refreshCount = useRefreshCount(
    isDefined(composer.manuscript) ? [composer.manuscript.id] : [],
  );

  // Nothing selected yet: list the papers instead of guessing which one to open.
  if (!isDefined(composer.manuscript)) {
    const hasPapers = composer.manuscripts.length > 0;
    const startActions = (
      <>
        <Button
          title="Import as new manuscript…"
          variant="primary"
          accent="blue"
          size="medium"
          disabled={isImportingNewManuscript}
          onClick={() => {
            void startImportAsNewManuscript();
          }}
        />
        <Button
          title="Create blank manuscript"
          variant="secondary"
          size="medium"
          onClick={() =>
            reportFailure(
              composer.createBlankManuscript(),
              'Could not create a manuscript',
            )
          }
        />
      </>
    );
    return (
      <ResearchSidePanelLayout>
        <StyledPage>
          <StyledContent>
            <ResearchPageHeader
              title="Compose"
              status={<WorkspaceBackupLink />}
            />
            {hasPapers ? (
              <StyledResearchActionBar role="group" aria-label="Start a paper">
                {startActions}
              </StyledResearchActionBar>
            ) : null}
            {hasPapers ? (
              <ManuscriptListLanding
                manuscripts={composer.manuscripts}
                sections={composer.allSections}
                onOpen={composer.selectManuscript}
              />
            ) : (
              <ResearchEmptyState title="No papers yet" actions={startActions}>
                Start from a Word, PDF, Markdown or text document you already
                have, or from a paper ZIP made here. With nothing written yet,
                create a blank paper and add the usual sections to it.
              </ResearchEmptyState>
            )}
            <ManuscriptImportWizardRoot />
          </StyledContent>
        </StyledPage>
      </ResearchSidePanelLayout>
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
  const duplicatePaper = () =>
    void composer
      .duplicateCurrentManuscript()
      .then(() =>
        enqueueSuccessSnackBar({
          message:
            'Created a copy of the paper with its comments. Submissions, reviews and Word files stay with the original.',
        }),
      )
      .catch(() =>
        enqueueErrorSnackBar({ message: 'Could not duplicate manuscript' }),
      );
  const navigateToSubmissionFix = (
    target: SubmissionCheckTarget,
    sectionId?: string,
  ) => {
    if (sectionId === undefined) selectComposerTab(target);
    else selectRelatedSection(sectionId);
  };
  return (
    <ResearchSidePanelLayout>
      <StyledPage>
        <StyledContent>
          <ResearchPageHeader
            title={manuscript.name ?? 'Untitled manuscript'}
            back={{ title: 'All manuscripts', to: buildManuscriptsIndexPath() }}
            status={
              <>
                <ResearchStatus kind={SAVE_STATUS[saveState].kind} isLive>
                  {SAVE_STATUS[saveState].text}
                </ResearchStatus>
                {saveState === 'failed' ? (
                  <Button
                    title="Retry save"
                    variant="secondary"
                    size="medium"
                    onClick={() => void retry()}
                  />
                ) : null}
                <WorkspaceBackupLink />
              </>
            }
            actions={
              <>
                {composer.manuscripts.length > 1 ? (
                  <ResearchMenu
                    title="Switch paper"
                    Icon={IconSwitchHorizontal}
                    isIconOnly={isMobile}
                    items={composer.manuscripts.map((candidate) => ({
                      id: candidate.id,
                      title: candidate.name ?? 'Untitled manuscript',
                      isSelected: candidate.id === manuscript.id,
                      onSelect: () =>
                        guardUnsavedNavigation(() =>
                          composer.selectManuscript(candidate.id),
                        ),
                    }))}
                  />
                ) : null}
                <ResearchMenu
                  title="More"
                  ariaLabel="More actions for this paper"
                  Icon={IconDotsVertical}
                  isIconOnly
                  items={[
                    {
                      id: 'duplicate',
                      title: 'Duplicate',
                      hint: 'Make a copy of this paper with its comments',
                      disabled: composer.isDuplicating || isRestoring,
                      onSelect: duplicatePaper,
                    },
                    {
                      id: 'record',
                      title: 'Record details',
                      hint: 'Status, dates and links of this paper',
                      to: buildManuscriptRecordPath(manuscript.id),
                    },
                  ]}
                />
              </>
            }
          />

          <ResearchTabBar
            label="Part of the paper"
            groupNames={COMPOSER_TAB_GROUP_NAMES}
            idPrefix="composer"
            tabs={COMPOSER_TABS}
            activeTabId={activeManuscriptComposerTab}
            onSelect={selectComposerTab}
          />

          <PaperDataProvider
            manuscript={manuscript}
            sections={composer.sections}
            figures={composer.figures}
            references={composer.references}
            datasets={composer.datasets}
            style={composer.effectiveStyle}
          >
            <StyledTabPanel
              role="tabpanel"
              id={`composer-${activeManuscriptComposerTab}-panel`}
              aria-label={
                COMPOSER_TABS.find(
                  ({ id }) => id === activeManuscriptComposerTab,
                )?.title
              }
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
                  onEditFrontMatter={() =>
                    setManuscriptComposerTab('titlePage')
                  }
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

              {activeManuscriptComposerTab === 'titlePage' ? (
                <AuthorDetailsCard
                  key={`${manuscript.id}-authors-${refreshCount}`}
                  manuscript={manuscript}
                  sectionCount={composer.sections.length}
                  onChanged={composer.refetchPackageRecords}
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

              {activeManuscriptComposerTab === 'data' ? (
                <ManuscriptDataTab key={manuscript.id} />
              ) : null}

              {activeManuscriptComposerTab === 'optional' ? (
                <ManuscriptOptionalTab key={manuscript.id} />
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

              {activeManuscriptComposerTab === 'submission' ? (
                <SubmissionPreparation
                  key={`${manuscript.id}-${effectiveJournal?.id}-${refreshCount}`}
                  manuscript={manuscript}
                  sections={composer.sections}
                  figures={composer.figures}
                  references={composer.references}
                  style={composer.effectiveStyle}
                  onChanged={composer.refetchPackageRecords}
                  onSaveAnswers={(values) =>
                    composer.saveSubmissionRequirementValues(
                      values,
                      effectiveJournal,
                    )
                  }
                  onOpenSection={selectRelatedSection}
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

              {activeManuscriptComposerTab === 'wordReview' &&
              isDefined(composer.bundle) ? (
                <ManuscriptWordReviewTab
                  bundle={composer.bundle}
                  onApplied={composer.reloadRestoredManuscript}
                  onApplyingChange={setIsRestoring}
                />
              ) : null}

              {activeManuscriptComposerTab === 'revisions' ? (
                <RevisionsTab
                  key={manuscript.id}
                  manuscript={manuscript}
                  journalName={
                    effectiveJournal?.name ?? manuscript.targetVenue ?? ''
                  }
                  style={composer.effectiveStyle}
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
          </PaperDataProvider>
          <ManuscriptStorageStatus />
        </StyledContent>
      </StyledPage>
    </ResearchSidePanelLayout>
  );
};

export const ManuscriptComposerPage = () => (
  <ManuscriptSaveStatusProvider>
    <ResearchSurface>
      <ResearchDialogFocusEffect />
      <ManuscriptComposerPageContent />
    </ResearchSurface>
  </ManuscriptSaveStatusProvider>
);
