import { styled } from '@linaria/react';
import {
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
} from 'react';
import { createPortal } from 'react-dom';
import { isDefined } from 'twenty-shared/utils';
import { IconX } from 'twenty-ui/display';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import { focusableElements } from '@/local-db/research/components/interface/focusableElements';
import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { ResearchSidePanelContext } from '@/local-db/research/components/interface/ResearchSidePanelContext';
import {
  SIDE_PANEL_SHEET_WIDTH,
  useResearchSidePanel,
} from '@/local-db/research/components/interface/useResearchSidePanel';
import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';

type ResearchSidePanelProps = {
  // The same id as its button has.
  panelId: string;
  title: string;
  // Which section, figure or reference it is about.
  subject?: string;
  // More room, for a table or a comparison.
  isWide?: boolean;
  isOpenAtFirst?: boolean;
  // Asked instead of closing, for a form that could lose what was typed.
  onRequestClose?: () => void;
  children: ReactNode;
  // Stays in view below the content, for a form with a button to save.
  footer?: ReactNode;
};

const StyledBackdrop = styled.div`
  display: none;

  @media (max-width: ${SIDE_PANEL_SHEET_WIDTH}px) {
    background: ${themeCssVariables.background.overlayPrimary};
    display: block;
    inset: 0;
    position: fixed;
    z-index: ${RootStackingContextZIndices.SidePanel};
  }
`;

const StyledPanel = styled.aside`
  background: ${themeCssVariables.background.primary};
  border-left: 1px solid ${themeCssVariables.border.color.light};
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  margin-left: ${themeCssVariables.spacing[2]};
  outline: none;
  overflow: hidden;
  width: 360px;

  &[data-wide] {
    width: 440px;
  }

  @media (max-width: ${SIDE_PANEL_SHEET_WIDTH}px) {
    height: 100dvh;
    margin: 0;
    position: fixed;
    right: 0;
    top: 0;
    z-index: ${RootStackingContextZIndices.SidePanel};

    &,
    &[data-wide] {
      width: min(100%, 480px);
    }
  }

  /* The app's navigation bar lies over the end of the sheet on a phone. */
  @media (max-width: ${MOBILE_VIEWPORT}px) {
    padding-bottom: 64px;
  }
`;

const StyledHeader = styled.header`
  align-items: flex-start;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-shrink: 0;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[3]} ${themeCssVariables.spacing[4]};
`;

const StyledHeading = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
  overflow-wrap: anywhere;

  & > h2 {
    color: ${themeCssVariables.font.color.primary};
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    line-height: 24px;
    margin: 0;

    /* As high as Close beside it. */
    @media (pointer: coarse) {
      line-height: 32px;
    }
  }

  /* A whole caption would push the settings away. */
  & > p {
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    color: ${themeCssVariables.font.color.secondary};
    display: -webkit-box;
    font-size: ${themeCssVariables.font.size.sm};
    margin: 0;
    overflow: hidden;
  }
`;

const StyledContent = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  min-height: 0;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[4]};
`;

const StyledFooter = styled.footer`
  align-items: center;
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]} ${themeCssVariables.spacing[4]};
`;

type SidePanelFrameProps = Omit<
  ResearchSidePanelProps,
  'isOpenAtFirst' | 'onRequestClose'
> & {
  isSheet: boolean;
  onClose: () => void;
};

const SidePanelFrame = ({
  panelId,
  title,
  subject,
  isWide = false,
  children,
  footer,
  isSheet,
  onClose,
}: SidePanelFrameProps) => {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const { takeFocus } = useContext(ResearchSidePanelContext);

  useEffect(() => {
    if (!takeFocus(panelId)) return;
    const panel = panelRef.current;
    // A form inside may have taken it already.
    if (panel?.contains(document.activeElement) === false) panel.focus();
  }, [panelId, takeFocus]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const panel = panelRef.current;
    // Lists and dialogs it opens are drawn elsewhere, but report here too.
    if (panel === null || !panel.contains(event.target as Node)) return;
    if (event.key === 'Escape' && !event.defaultPrevented) {
      // An open list closes first.
      const hasOpenList =
        panel.querySelector('[aria-haspopup][aria-expanded="true"]') !== null;
      if (hasOpenList) return;
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !isSheet) return;
    const reachable = focusableElements(panel);
    const edge = event.shiftKey ? reachable[0] : reachable.at(-1);
    const isAtEdge =
      document.activeElement === edge ||
      (event.shiftKey && document.activeElement === panel);
    if (!isAtEdge) return;
    event.preventDefault();
    (event.shiftKey ? reachable.at(-1) : reachable[0])?.focus();
  };

  return (
    <>
      <StyledBackdrop onClick={onClose} />
      <StyledPanel
        ref={panelRef}
        role={isSheet ? 'dialog' : undefined}
        aria-modal={isSheet || undefined}
        aria-labelledby={titleId}
        data-side-panel-id={panelId}
        data-wide={isWide || undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <StyledHeader>
          <StyledHeading>
            <h2 id={titleId}>{title}</h2>
            {isDefined(subject) && subject.length > 0 ? <p>{subject}</p> : null}
          </StyledHeading>
          <ResearchButton
            title="Close"
            Icon={IconX}
            level="text"
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
          />
        </StyledHeader>
        <StyledContent>{children}</StyledContent>
        {isDefined(footer) ? <StyledFooter>{footer}</StyledFooter> : null}
      </StyledPanel>
    </>
  );
};

// The settings of one thing, beside the screen it belongs to. On a phone it
// covers the screen until it is closed.
export const ResearchSidePanel = ({
  isOpenAtFirst,
  onRequestClose,
  ...frameProps
}: ResearchSidePanelProps) => {
  const { slot } = useContext(ResearchSidePanelContext);
  const { isOpen, isSheet, close } = useResearchSidePanel(frameProps.panelId, {
    isOpenAtFirst,
  });

  if (!isOpen || slot === null) return null;

  return (
    <>
      {createPortal(
        <SidePanelFrame
          // oxlint-disable-next-line react/jsx-props-no-spreading
          {...frameProps}
          isSheet={isSheet}
          onClose={onRequestClose ?? close}
        />,
        slot,
      )}
    </>
  );
};
