import { styled } from '@linaria/react';
import { type ComponentPropsWithoutRef, forwardRef } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { type IconComponent, IconChevronDown } from 'twenty-ui/display';
import { GRAY_SCALE_LIGHT } from 'twenty-ui/theme';
import { themeCssVariables } from 'twenty-ui/theme-constants';

export type ResearchButtonLevel = 'main' | 'outlined' | 'text';

type ResearchButtonProps = {
  title: string;
  level?: ResearchButtonLevel;
  Icon?: IconComponent;
  // Shows the sign alone. The title is still read out, and shown on hover.
  isIconOnly?: boolean;
  // A small arrow for a button that opens a menu.
  hasMenu?: boolean;
} & Omit<ComponentPropsWithoutRef<'button'>, 'title' | 'type' | 'children'>;

// Looks like Twenty's Button, for what that one cannot say to a screen reader:
// that it opens something, and whether that is open now.
const StyledButton = styled.button`
  align-items: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: ${themeCssVariables.border.radius.sm};
  box-sizing: border-box;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  flex-shrink: 0;
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${themeCssVariables.font.weight.medium};
  gap: ${themeCssVariables.spacing[1]};
  height: 32px;
  justify-content: center;
  max-width: 100%;
  padding: 0 ${themeCssVariables.spacing[2]};
  white-space: nowrap;

  &[data-level='outlined'] {
    border-color: ${themeCssVariables.border.color.medium};
  }

  &[data-level='main'] {
    background: ${themeCssVariables.color.blue};
    color: ${GRAY_SCALE_LIGHT.gray1};
  }

  &[data-level='text'] {
    height: 24px;
  }

  &[data-icon-only] {
    padding: 0;
    width: 32px;
  }

  &[data-icon-only][data-level='text'] {
    width: 24px;
  }

  @media (pointer: coarse) {
    &[data-level='text'] {
      height: 32px;
    }

    &[data-icon-only][data-level='text'] {
      width: 32px;
    }
  }

  &[aria-expanded='true']:not([data-level='main']),
  &:hover:not(:disabled):not([data-level='main']) {
    background: ${themeCssVariables.background.transparent.light};
  }

  &[data-level='main']:hover:not(:disabled) {
    /* Darker in light and in dark, so that the words stay readable. */
    background: color-mix(
      in srgb,
      ${themeCssVariables.color.blue} 88%,
      ${GRAY_SCALE_LIGHT.gray12}
    );
  }

  &:disabled {
    color: ${themeCssVariables.font.color.extraLight};
  }

  & > svg {
    flex-shrink: 0;
  }
`;

const StyledTitle = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const ResearchButton = forwardRef<
  HTMLButtonElement,
  ResearchButtonProps
>(
  (
    {
      title,
      level = 'outlined',
      Icon,
      isIconOnly = false,
      hasMenu = false,
      'aria-label': ariaLabel,
      ...buttonProps
    },
    ref,
  ) => (
    <StyledButton
      ref={ref}
      type="button"
      data-level={level}
      data-icon-only={isIconOnly || undefined}
      aria-label={isIconOnly ? (ariaLabel ?? title) : ariaLabel}
      title={isIconOnly ? title : undefined}
      // oxlint-disable-next-line react/jsx-props-no-spreading
      {...buttonProps}
    >
      {isDefined(Icon) ? (
        <Icon size={isIconOnly ? 16 : 14} aria-hidden />
      ) : null}
      {isIconOnly ? null : <StyledTitle>{title}</StyledTitle>}
      {hasMenu && !isIconOnly ? (
        <IconChevronDown size={14} aria-hidden />
      ) : null}
    </StyledButton>
  ),
);

ResearchButton.displayName = 'ResearchButton';
