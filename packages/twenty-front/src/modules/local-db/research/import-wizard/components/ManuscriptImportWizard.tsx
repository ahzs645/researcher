import { styled } from '@linaria/react';
import { useCallback, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { ModalHeader } from 'twenty-ui/layout';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import { ManuscriptImportMapStep } from '@/local-db/research/import-wizard/components/ManuscriptImportMapStep';
import { ManuscriptImportReviewStep } from '@/local-db/research/import-wizard/components/ManuscriptImportReviewStep';
import { ManuscriptImportUploadStep } from '@/local-db/research/import-wizard/components/ManuscriptImportUploadStep';
import { PaperZipImportStep } from '@/local-db/research/import-wizard/components/PaperZipImportStep';
import { MANUSCRIPT_IMPORT_WIZARD_MODAL_ID } from '@/local-db/research/import-wizard/constants/ManuscriptImportWizardModalId';
import { MANUSCRIPT_IMPORT_WIZARD_STEPS } from '@/local-db/research/import-wizard/constants/ManuscriptImportWizardSteps';
import { type ManuscriptImportWizardOptions } from '@/local-db/research/import-wizard/states/manuscriptImportWizardState';
import { type ImportedDocument } from '@/local-db/research/manuscript/manuscriptDocImport';
import { type ImportedDocumentSource } from '@/local-db/research/manuscript/manuscriptDocxFile';
import { type ImportBlockOverrides } from '@/local-db/research/manuscript/manuscriptImportBlocks';
import { type PreparedManuscriptImport } from '@/local-db/research/manuscript/manuscriptImportPrepare';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import { StepBar } from '@/ui/navigation/step-bar/components/StepBar';

type ManuscriptImportWizardProps = {
  options: ManuscriptImportWizardOptions;
  onClose: () => void;
};

type BlocksDocumentSource = Extract<ImportedDocumentSource, { kind: 'blocks' }>;

type ReviewPayload = {
  document: ImportedDocument;
  sourceName: string;
};

const STEP_LABELS = ['Upload', 'Map document', 'Review & commit'] as const;

const StyledModalContent = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  height: min(800px, calc(100vh - 64px));
  min-height: 600px;
  min-width: 800px;

  @media (max-width: 900px), (max-height: 700px) {
    height: calc(100dvh - 24px);
    min-height: 0;
    min-width: 0;
    width: calc(100vw - 24px);
  }

  /* The app's navigation bar lies over the end of the dialog on a phone. */
  @media (max-width: ${MOBILE_VIEWPORT}px) {
    padding-bottom: 64px;
  }
`;

const StyledHeaderContent = styled.div`
  align-items: center;
  display: flex;
  flex: 1;
  gap: ${themeCssVariables.spacing[4]};
`;

const StyledStepContent = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
`;

const isFormElementFocused = (): boolean => {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return false;
  return (
    ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(activeElement.tagName) ||
    activeElement.isContentEditable
  );
};

export const ManuscriptImportWizard = ({
  options,
  onClose,
}: ManuscriptImportWizardProps) => {
  const { enqueueDialog } = useDialogManager();
  const [activeStep, setActiveStep] = useState(0);
  const [blocksSource, setBlocksSource] = useState<BlocksDocumentSource | null>(
    null,
  );
  const [reconcile, setReconcile] = useState(true);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(
    null,
  );
  const [paperZipFile, setPaperZipFile] = useState<File | null>(null);
  const [enterHandler, setEnterHandler] = useState<(() => void) | null>(null);
  const [closeInterception, setCloseInterception] = useState<
    (() => boolean) | null
  >(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [mapOverrides, setMapOverrides] = useState<ImportBlockOverrides>({});

  const registerEnterHandler = useCallback((handler: (() => void) | null) => {
    setEnterHandler(() => handler);
  }, []);

  const registerCloseInterception = useCallback(
    (handler: (() => boolean) | null) => {
      setCloseInterception(() => handler);
    },
    [],
  );

  const handleEnter = () => {
    if (!isFormElementFocused()) enterHandler?.();
  };

  const confirmOnClose = () => {
    if (isCommitting) return;
    if (closeInterception?.() === true) return;
    if (activeStep === 0) {
      onClose();
      return;
    }
    enqueueDialog({
      title: 'Exit manuscript import',
      message: 'Are you sure? Your mapping changes will not be saved.',
      buttons: [
        { title: 'Cancel' },
        {
          title: 'Exit',
          accent: 'danger',
          role: 'confirm',
          onClick: onClose,
        },
      ],
    });
  };

  const handleBlocksLoaded = useCallback(
    (source: BlocksDocumentSource, shouldReconcile: boolean) => {
      setBlocksSource(source);
      setReconcile(shouldReconcile);
      setActiveStep(1);
    },
    [],
  );

  const handlePortableLoaded = useCallback(
    (
      document: ImportedDocument,
      sourceName: string,
      shouldReconcile: boolean,
      file: File,
    ) => {
      setReconcile(shouldReconcile);
      setReviewPayload({
        document,
        sourceName,
      });
      // Papers kept in this browser can be compared with the one in the ZIP.
      setPaperZipFile(isTwentyDataBridgeMode() ? file : null);
      setActiveStep(2);
    },
    [],
  );

  const handleMapContinue = useCallback(
    (
      document: ImportedDocument,
      _preparedImport: PreparedManuscriptImport,
      sourceName: string,
    ) => {
      setReviewPayload({ document, sourceName });
      setPaperZipFile(null);
      setActiveStep(2);
    },
    [],
  );
  const handleReviewBack = () => {
    setActiveStep(blocksSource === null ? 0 : 1);
  };

  return (
    <ModalStatefulWrapper
      size="extraLarge"
      padding="none"
      modalInstanceId={MANUSCRIPT_IMPORT_WIZARD_MODAL_ID}
      isClosable
      onClose={confirmOnClose}
      onEnter={handleEnter}
      shouldCloseModalOnClickOutsideOrEscape={false}
      renderInDocumentBody
      accessibilityLabel="Import manuscript"
    >
      <ResearchSurface>
        <StyledModalContent>
          <ModalHeader
            hasBorderBottom
            paddingHorizontal={30}
            backgroundColor={themeCssVariables.background.secondary}
          >
            <StyledHeaderContent>
              <StepBar activeStep={activeStep}>
                {MANUSCRIPT_IMPORT_WIZARD_STEPS.map((step, index) => (
                  <StepBar.Step
                    key={step}
                    activeStep={activeStep}
                    label={STEP_LABELS[index]}
                  />
                ))}
              </StepBar>
              <Button
                title="Close"
                variant="tertiary"
                size="small"
                disabled={isCommitting}
                onClick={confirmOnClose}
              />
            </StyledHeaderContent>
          </ModalHeader>
          <StyledStepContent>
            {activeStep === 0 ? (
              <ManuscriptImportUploadStep
                onBlocksLoaded={handleBlocksLoaded}
                onPortableLoaded={handlePortableLoaded}
                registerEnterHandler={registerEnterHandler}
              />
            ) : activeStep === 1 && blocksSource !== null ? (
              <ManuscriptImportMapStep
                blocks={blocksSource.blocks}
                sourceInfo={blocksSource.sourceInfo}
                sourceName={blocksSource.sourceName}
                reconcile={reconcile}
                existingReferences={options.existingReferences}
                existingFigureRefKeys={options.existingFigureRefKeys}
                tableStyle={options.exportTableStyle ?? 'ACADEMIC'}
                initialOverrides={mapOverrides}
                onOverridesChange={setMapOverrides}
                onBack={() => setActiveStep(0)}
                onContinue={handleMapContinue}
                registerEnterHandler={registerEnterHandler}
                registerCloseInterception={registerCloseInterception}
              />
            ) : activeStep === 2 && paperZipFile !== null ? (
              <PaperZipImportStep
                file={paperZipFile}
                openManuscriptId={options.manuscriptId}
                isNewManuscript={options.isNewManuscript === true}
                registerCommitState={setIsCommitting}
                onAddParts={() => setPaperZipFile(null)}
                onBack={() => setActiveStep(0)}
              />
            ) : activeStep === 2 && reviewPayload !== null ? (
              <ManuscriptImportReviewStep
                initialDocument={reviewPayload.document}
                sourceName={reviewPayload.sourceName}
                reconcile={reconcile}
                options={options}
                onClose={onClose}
                registerCommitState={setIsCommitting}
                onBack={handleReviewBack}
              />
            ) : null}
          </StyledStepContent>
        </StyledModalContent>
      </ResearchSurface>
    </ModalStatefulWrapper>
  );
};
