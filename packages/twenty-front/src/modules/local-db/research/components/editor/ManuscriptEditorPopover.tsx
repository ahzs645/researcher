import { styled } from '@linaria/react';
import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { focusableElements } from '@/local-db/research/components/interface/focusableElements';
import { ResearchSurface } from '@/local-db/research/components/interface/ResearchSurface';
// Rendered into document.body via a portal: anchors (equation blocks, citation
// chips) live inside overflow-clipped editor nodes, so an absolutely
// positioned child popover would be invisible.
const StyledPopover = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  max-height: min(480px, calc(100vh - 16px));
  max-width: min(560px, calc(100vw - 16px));
  min-width: 300px;
  overflow: auto;
  padding: ${themeCssVariables.spacing[3]};
  position: fixed;
  z-index: 1000;
`;

const POPOVER_VIEWPORT_MARGIN = 8;

type ManuscriptEditorPopoverProps = {
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  onClose: () => void;
};

export const ManuscriptEditorPopover = ({
  anchorRef,
  children,
  onClose,
}: ManuscriptEditorPopoverProps) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  useLayoutEffect(() => {
    const anchorRect = anchorRef.current?.getBoundingClientRect();
    const size = popoverRef.current?.getBoundingClientRect();
    if (anchorRect === undefined || size === undefined) return;
    const maxLeft = window.innerWidth - size.width - POPOVER_VIEWPORT_MARGIN;
    const maxTop = window.innerHeight - size.height - POPOVER_VIEWPORT_MARGIN;
    const above = anchorRect.top - size.height - 4;
    const below = anchorRect.bottom + 4;
    setPosition({
      // Above only where it does not fit below and does fit there.
      top: below > maxTop && above >= POPOVER_VIEWPORT_MARGIN ? above : below,
      left: Math.max(
        POPOVER_VIEWPORT_MARGIN,
        Math.min(anchorRect.left, maxLeft),
      ),
    });
  }, [anchorRef]);

  // The popover is at the end of the page, where the Tab key would find it last.
  useEffect(() => {
    const popover = popoverRef.current;
    const anchor = anchorRef.current;
    if (popover === null) return;
    if (!popover.contains(document.activeElement)) {
      // The first field rather than a button that removes something.
      const candidates = focusableElements(popover);
      (
        candidates.find((candidate) =>
          candidate.matches('input:not([type=checkbox]), textarea'),
        ) ?? candidates[0]
      )?.focus();
    }
    return () => {
      const focused = document.activeElement;
      if (anchor === null || !(focused === document.body || focused === null)) {
        return;
      }
      (focusableElements(anchor)[0] ?? anchor).focus();
    };
  }, [anchorRef]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      const insideAnchor = anchorRef.current?.contains(event.target) === true;
      const insidePopover = popoverRef.current?.contains(event.target) === true;
      if (!insideAnchor && !insidePopover) onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anchorRef, onClose]);

  const stopEditorFocus = (event: ReactMouseEvent) => event.stopPropagation();

  return (
    <>
      {createPortal(
        <ResearchSurface>
          <StyledPopover
            ref={popoverRef}
            role="dialog"
            style={{ top: position.top, left: position.left }}
            onMouseDown={stopEditorFocus}
          >
            {children}
          </StyledPopover>
        </ResearchSurface>,
        document.body,
      )}
    </>
  );
};
