import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { IconX } from 'twenty-ui/display';
import { MOBILE_VIEWPORT, themeCssVariables } from 'twenty-ui/theme-constants';

import { RESEARCH_LINK_COLOR } from '@/local-db/research/components/interface/researchSurfaceColors';
import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

type ResearchDialogProps = {
  // Open it with `openModal(dialogId)` of `useModal`.
  dialogId: string;
  title: string;
  children: ReactNode;
  // Large for pictures side by side.
  size?: 'medium' | 'large';
  // The main action first. "Close" is there already.
  footer?: ReactNode;
  onClose?: () => void;
};

const StyledDialog = styled.div`
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.md};
  gap: ${themeCssVariables.spacing[4]};
  max-height: 90dvh;
  min-height: 0;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[5]};

  /* Clear of the bar at the foot of a phone, which lies over dialogs. */
  @media (max-width: ${MOBILE_VIEWPORT}px) {
    max-height: calc(100dvh - 144px);
  }

  & a {
    color: ${RESEARCH_LINK_COLOR};
  }

  & > header {
    align-items: flex-start;
    display: flex;
    gap: ${themeCssVariables.spacing[2]};
    justify-content: space-between;
  }

  & > header > h2 {
    font-size: ${themeCssVariables.font.size.lg};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    line-height: 24px;
    margin: 0;

    /* As high as Close beside it. */
    @media (pointer: coarse) {
      line-height: 32px;
    }
  }

  /* Stays in sight below a long list. */
  & > footer {
    background: ${themeCssVariables.background.primary};
    bottom: calc(-1 * ${themeCssVariables.spacing[5]});
    display: flex;
    flex-wrap: wrap;
    gap: ${themeCssVariables.spacing[2]};
    margin: 0 0 calc(-1 * ${themeCssVariables.spacing[5]});
    padding: ${themeCssVariables.spacing[2]} 0 ${themeCssVariables.spacing[5]};
    position: sticky;
  }
`;

// A short task that is finished or left: adding something, or setting it up.
// Twenty's modal keeps the keyboard inside and gives it back.
export const ResearchDialog = ({
  dialogId,
  title,
  children,
  size = 'medium',
  footer,
  onClose,
}: ResearchDialogProps) => {
  const { closeModal } = useModal();
  const close = () => {
    closeModal(dialogId);
    onClose?.();
  };

  return (
    <ModalStatefulWrapper
      modalInstanceId={dialogId}
      size={size}
      padding="none"
      isClosable
      autoHeight
      onClose={onClose}
      renderInDocumentBody
      accessibilityLabel={title}
    >
      <ResearchSurface>
        <StyledDialog>
          <header>
            <h2>{title}</h2>
            <ResearchButton
              title="Close"
              Icon={IconX}
              level="text"
              onClick={close}
            />
          </header>
          {children}
          {isDefined(footer) ? <footer>{footer}</footer> : null}
        </StyledDialog>
      </ResearchSurface>
    </ModalStatefulWrapper>
  );
};
