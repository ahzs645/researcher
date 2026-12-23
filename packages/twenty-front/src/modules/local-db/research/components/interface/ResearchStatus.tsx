import { styled } from '@linaria/react';
import { type ReactNode } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconLoader,
} from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';

export type ResearchStatusKind = 'good' | 'busy' | 'problem' | 'note';

type ResearchStatusProps = {
  kind: ResearchStatusKind;
  children: ReactNode;
  // Read out when it changes. Leave it off for text that never changes.
  isLive?: boolean;
};

const STATUS_ICONS = {
  good: IconCheck,
  busy: IconLoader,
  problem: IconAlertTriangle,
  note: IconInfoCircle,
};

const StyledStatus = styled.span`
  align-items: center;
  color: ${themeCssVariables.font.color.secondary};
  display: inline-flex;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[1]};

  & > svg {
    flex-shrink: 0;
  }

  &[data-kind='good'] > svg {
    color: ${themeCssVariables.color.green};
  }

  &[data-kind='problem'] {
    color: ${themeCssVariables.font.color.danger};
    font-weight: ${themeCssVariables.font.weight.medium};
  }
`;

// Every kind has its own sign, so the colour is never the only difference.
export const ResearchStatus = ({
  kind,
  children,
  isLive = false,
}: ResearchStatusProps) => {
  const Icon = STATUS_ICONS[kind];
  return (
    <StyledStatus
      data-kind={kind}
      role={isLive ? 'status' : undefined}
      aria-live={isLive ? 'polite' : undefined}
    >
      <Icon size={14} aria-hidden />
      {children}
    </StyledStatus>
  );
};
