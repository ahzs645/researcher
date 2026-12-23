import { flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { styled } from '@linaria/react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { isDefined } from 'twenty-shared/utils';
import { type IconComponent, IconCheck } from 'twenty-ui/display';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  ResearchButton,
  type ResearchButtonLevel,
} from '@/local-db/research/components/interface/ResearchButton';

export type ResearchMenuItem = {
  id: string;
  title: string;
  // One short line for an action that is not obvious.
  hint?: string;
  isSelected?: boolean;
  disabled?: boolean;
  // Deletes something: last in the menu, in red, below a line.
  isDanger?: boolean;
  // A line before it, where another kind of action begins.
  startsGroup?: boolean;
} & ({ to: string } | { onSelect: () => void });

type ResearchMenuProps = {
  title: string;
  items: ResearchMenuItem[];
  align?: 'left' | 'right';
  level?: ResearchButtonLevel;
  Icon?: IconComponent;
  // For a narrow row. The title is still read out, and shown on hover.
  isIconOnly?: boolean;
  // What is read out, when the title alone does not say whose actions they are.
  ariaLabel?: string;
};

const EDGE_OF_SCREEN = 12;

const StyledMenu = styled.div`
  display: inline-flex;
  min-width: 0;
`;

const StyledList = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  max-width: min(420px, calc(100vw - 24px));
  min-width: 200px;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[1]};
  width: max-content;
  z-index: 30;

  & > [role^='menuitem'] {
    align-items: flex-start;
    background: none;
    border: none;
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: ${themeCssVariables.font.color.primary};
    cursor: pointer;
    display: flex;
    flex-shrink: 0;
    font-size: ${themeCssVariables.font.size.md};
    gap: ${themeCssVariables.spacing[2]};
    min-height: 32px;
    padding: 7px ${themeCssVariables.spacing[2]};
    text-align: left;
    text-decoration: none;
  }

  & > [role^='menuitem']:hover:not(:disabled) {
    background: ${themeCssVariables.background.transparent.light};
  }

  & > [role^='menuitem']:focus-visible {
    outline-offset: -2px;
  }

  & > [role^='menuitem'][data-danger] {
    color: ${themeCssVariables.font.color.danger};
  }

  & > [role^='menuitem']:disabled {
    color: ${themeCssVariables.font.color.extraLight};
  }

  & > hr {
    border: 0;
    border-top: 1px solid ${themeCssVariables.border.color.light};
    flex-shrink: 0;
    margin: ${themeCssVariables.spacing[1]} 0;
    width: 100%;
  }
`;

const StyledCopy = styled.span`
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
`;

const StyledHint = styled.span`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
`;

const StyledSign = styled.span`
  display: inline-flex;
  flex-shrink: 0;
  padding-top: 1px;
  width: 14px;
`;

// A labelled button with a list of actions, for what is not needed every day.
export const ResearchMenu = ({
  title,
  items,
  align = 'right',
  level,
  Icon,
  isIconOnly,
  ariaLabel,
}: ResearchMenuProps) => {
  const listId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const canBeSelected = items.some((item) => isDefined(item.isSelected));
  // Fixed to the screen, so a list or panel that scrolls does not cut it off.
  const { refs, floatingStyles } = useFloating({
    open: isOpen,
    placement: align === 'right' ? 'bottom-end' : 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: [
      offset(4),
      flip({ padding: EDGE_OF_SCREEN }),
      shift({ padding: EDGE_OF_SCREEN }),
      size({
        padding: EDGE_OF_SCREEN,
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${Math.min(420, Math.max(160, availableHeight))}px`;
        },
      }),
    ],
  });

  const menuItems = () => [
    ...(menuRef.current?.querySelectorAll<HTMLElement>(
      "[role^='menuitem']:not(:disabled)",
    ) ?? []),
  ];
  const close = (shouldReturnFocus: boolean) => {
    setIsOpen(false);
    if (shouldReturnFocus) menuRef.current?.querySelector('button')?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    const found = menuItems();
    const selected = found.find(
      (item) => item.getAttribute('aria-checked') === 'true',
    );
    (selected ?? found[0])?.focus({ preventScroll: true });
    const closeOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    // It would stay behind when the page moves under it.
    document.addEventListener('scroll', closeOutside, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('scroll', closeOutside, true);
    };
  }, [isOpen]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    if (event.key === 'Tab') {
      setIsOpen(false);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const found = menuItems();
    const index = found.indexOf(document.activeElement as HTMLElement);
    const nextIndex =
      event.key === 'ArrowDown'
        ? (index + 1) % found.length
        : event.key === 'ArrowUp'
          ? (index - 1 + found.length) % found.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? found.length - 1
              : null;
    if (nextIndex === null) return;
    event.preventDefault();
    found[nextIndex]?.focus();
  };

  return (
    <StyledMenu ref={menuRef} onKeyDown={handleKeyDown}>
      <ResearchButton
        ref={refs.setReference}
        title={title}
        level={level}
        Icon={Icon}
        isIconOnly={isIconOnly}
        hasMenu
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        onClick={() => setIsOpen((isCurrentlyOpen) => !isCurrentlyOpen)}
      />
      {isOpen ? (
        <StyledList
          ref={refs.setFloating}
          id={listId}
          role="menu"
          aria-label={ariaLabel ?? title}
          style={floatingStyles}
        >
          {items.flatMap((item, index) => {
            const content = (
              <>
                {canBeSelected ? (
                  <StyledSign aria-hidden>
                    {item.isSelected === true ? <IconCheck size={14} /> : null}
                  </StyledSign>
                ) : null}
                <StyledCopy>
                  {item.title}
                  {isDefined(item.hint) ? (
                    <StyledHint>{item.hint}</StyledHint>
                  ) : null}
                </StyledCopy>
              </>
            );
            const hasLine =
              index > 0 &&
              (item.isDanger === true || item.startsGroup === true);
            return [
              ...(hasLine ? [<hr key={`${item.id}-line`} />] : []),
              'to' in item ? (
                <Link
                  key={item.id}
                  role="menuitem"
                  tabIndex={-1}
                  to={item.to}
                  onClick={() => close(false)}
                >
                  {content}
                </Link>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  role={
                    isDefined(item.isSelected) ? 'menuitemradio' : 'menuitem'
                  }
                  aria-checked={item.isSelected}
                  data-danger={item.isDanger || undefined}
                  tabIndex={-1}
                  disabled={item.disabled}
                  onClick={() => {
                    close(true);
                    item.onSelect();
                  }}
                >
                  {content}
                </button>
              ),
            ];
          })}
        </StyledList>
      ) : null}
    </StyledMenu>
  );
};
