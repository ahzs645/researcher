import { styled } from '@linaria/react';
import { useEffect, useRef, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { Button } from 'twenty-ui/input';
import { ModalBackdrop } from 'twenty-ui/layout';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import {
  getBridgeWorkspaceSetup,
  setBridgeWorkspaceSetup,
} from '@/local-db/data-source/bridgeSystemStore';
import { isBridgeDemoOpen } from '@/local-db/data-source/buildBridgeDataSource';
import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import { keepFocusInside } from '@/local-db/research/components/interface/keepFocusInside';
import { RESEARCH_BACKUP_PATH } from '@/local-db/research/researchMetadataBuilder';
import { type WorkspaceMode } from '@/local-db/research/researchObjectModel';
import { getTwentyDataBridgeConfig } from '@/local-db/twenty-local/getTwentyDataBridgeConfig';
import { getTwentyRawPathPrefix } from '@/local-db/twenty-local/getTwentyPublicBasePath';
import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

const StyledOverlay = styled.div`
  align-items: center;
  display: flex;
  inset: 0;
  justify-content: center;
  padding: ${themeCssVariables.spacing[4]};
  position: fixed;
  z-index: ${RootStackingContextZIndices.RootModal};
`;

const StyledCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  max-width: 520px;
  outline: none;
  padding: ${themeCssVariables.spacing[8]};
  position: relative;
  width: 100%;
`;

const StyledTitle = styled.h1`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.xl};
  font-weight: ${themeCssVariables.font.weight.semiBold};
  margin: 0;
`;

const StyledSubtitle = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.md};
  line-height: 1.5;
  margin: 0;
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledChoices = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[4]};

  @media (max-width: ${MOBILE_VIEWPORT}px) {
    flex-direction: column;
  }
`;

const StyledChoice = styled.button<{ disabled: boolean }>`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  cursor: ${({ disabled }) => (disabled ? 'default' : 'pointer')};
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  opacity: ${({ disabled }) => (disabled ? 0.6 : 1)};
  padding: ${themeCssVariables.spacing[4]};
  text-align: left;

  &:hover {
    border-color: ${({ disabled }) =>
      disabled
        ? themeCssVariables.border.color.medium
        : themeCssVariables.color.blue};
  }
`;

const StyledChoiceTitle = styled.span`
  color: ${themeCssVariables.font.color.primary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.semiBold};
`;

const StyledChoiceDescription = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.sm};
  line-height: 1.4;
`;

// First-run persona picker for the local bridge: asks whether this is a solo
// researcher or a lab, persists the choice, adapts the nav, then reloads so the
// rebuilt nav + persona take effect. Renders nothing once setup is done (or in
// convex mode, where the workspace lives on the backend).
export const ResearchWorkspaceSetupModal = () => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // `undefined` while the bridge read is in flight — keeps the modal hidden
  // until we know the real state instead of flashing it on every boot.
  const [setupCompleted, setSetupCompleted] = useState<boolean | undefined>(
    undefined,
  );

  const isLocalBridge = getTwentyDataBridgeConfig()?.mode === 'local';

  // Read `setupCompleted` straight from the bridge store: it's a bridge-only
  // field that Apollo strips out of `currentWorkspaceState`, so reading it from
  // the atom would leave this stuck at "not set up" and reload forever.
  useEffect(() => {
    if (!isLocalBridge) return;
    let isMounted = true;
    void getBridgeWorkspaceSetup().then((setup) => {
      if (isMounted) setSetupCompleted(setup?.setupCompleted ?? true);
    });
    return () => {
      isMounted = false;
    };
  }, [isLocalBridge]);

  const shouldShow =
    isLocalBridge && isDefined(currentWorkspace) && setupCompleted === false;

  // The app behind it cannot be used yet, so the keyboard stays in here.
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = cardRef.current;
    if (!shouldShow || card === null) return;
    card.focus();
    const handleKeyDown = keepFocusInside(card);
    card.addEventListener('keydown', handleKeyDown);
    return () => card.removeEventListener('keydown', handleKeyDown);
  }, [shouldShow]);

  if (!shouldShow) {
    return null;
  }

  const handleChoose = async (workspaceMode: WorkspaceMode) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    await setBridgeWorkspaceSetup(workspaceMode);
    // Reload so the rebuilt nav (and the chosen persona) hydrate everywhere.
    window.location.reload();
  };

  // The backup says which of the two it was, and the import sets that.
  const handleImportBackup = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    await setBridgeWorkspaceSetup('SOLO');
    window.location.assign(
      `${getTwentyRawPathPrefix()}${RESEARCH_BACKUP_PATH}`,
    );
  };

  return (
    <>
      <ModalBackdrop
        overlay="dark"
        backdropZIndex={RootStackingContextZIndices.RootModalBackDrop}
      />
      <ResearchSurface>
        <StyledOverlay>
          <StyledCard
            ref={cardRef}
            role="dialog"
            aria-modal
            aria-labelledby="research-workspace-setup-title"
            tabIndex={-1}
          >
            <StyledTitle id="research-workspace-setup-title">
              Welcome to your research workspace
            </StyledTitle>
            <StyledSubtitle>
              How will you use it? You can change this later — it just tailors
              the navigation and defaults.
            </StyledSubtitle>
            <StyledChoices>
              <StyledChoice
                type="button"
                disabled={isSubmitting}
                onClick={() => handleChoose('SOLO')}
              >
                <StyledChoiceTitle>Solo researcher</StyledChoiceTitle>
                <StyledChoiceDescription>
                  Track your own projects, funding, collaborators, outputs, and
                  obligations without lab administration.
                </StyledChoiceDescription>
              </StyledChoice>
              <StyledChoice
                type="button"
                disabled={isSubmitting}
                onClick={() => handleChoose('LAB')}
              >
                <StyledChoiceTitle>Research lab</StyledChoiceTitle>
                <StyledChoiceDescription>
                  Manage several researchers, projects, and a shared funding
                  pipeline.
                </StyledChoiceDescription>
              </StyledChoice>
            </StyledChoices>
            <StyledActions>
              <Button
                title="Set up solo workspace"
                variant="primary"
                accent="blue"
                disabled={isSubmitting}
                onClick={() => handleChoose('SOLO')}
              />
              {/* A backup belongs in the person's own workspace, not the demo. */}
              {!isBridgeDemoOpen() ? (
                <Button
                  title="Import a backup…"
                  variant="tertiary"
                  disabled={isSubmitting}
                  onClick={() => void handleImportBackup()}
                />
              ) : null}
            </StyledActions>
          </StyledCard>
        </StyledOverlay>
      </ResearchSurface>
    </>
  );
};
