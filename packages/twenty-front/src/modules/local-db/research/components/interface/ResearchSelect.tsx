import { styled } from '@linaria/react';
import { type ComponentPropsWithoutRef } from 'react';
import { IconChevronDown } from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';

type ResearchSelectProps = ComponentPropsWithoutRef<'select'> & {
  // Takes the width of what surrounds it. Leave it out beside other controls.
  isFullWidth?: boolean;
};

const StyledFrame = styled.span`
  color: ${themeCssVariables.font.color.primary};
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
  position: relative;

  &[data-full-width] {
    display: flex;
    width: 100%;
  }

  & > select {
    appearance: none;
    background-color: ${themeCssVariables.background.transparent.lighter};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: inherit;
    cursor: pointer;
    font-family: inherit;
    font-size: ${themeCssVariables.font.size.md};
    font-weight: ${themeCssVariables.font.weight.regular};
    height: 32px;
    min-width: 0;
    padding: 0 ${themeCssVariables.spacing[7]} 0 ${themeCssVariables.spacing[2]};
    text-overflow: ellipsis;
    width: 100%;
  }

  & > select:disabled {
    color: ${themeCssVariables.font.color.tertiary};
    cursor: not-allowed;
  }

  & option,
  & optgroup {
    background: ${themeCssVariables.background.primary};
    color: ${themeCssVariables.font.color.primary};
  }

  & > svg {
    color: ${themeCssVariables.font.color.tertiary};
    pointer-events: none;
    position: absolute;
    right: ${themeCssVariables.spacing[2]};
    top: calc(50% - 8px);
  }
`;

// The browser's own list, which a phone shows full size and a keyboard searches,
// in the frame of Twenty's Select. Give it `<option>`s as usual.
export const ResearchSelect = ({
  isFullWidth = false,
  children,
  ...selectProps
}: ResearchSelectProps) => (
  <StyledFrame data-full-width={isFullWidth || undefined}>
    {/* oxlint-disable-next-line react/jsx-props-no-spreading */}
    <select {...selectProps}>{children}</select>
    <IconChevronDown size={16} aria-hidden />
  </StyledFrame>
);
