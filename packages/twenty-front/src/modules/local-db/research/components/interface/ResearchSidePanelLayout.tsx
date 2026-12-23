import { styled } from '@linaria/react';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';

import { ResearchSidePanelContext } from '@/local-db/research/components/interface/ResearchSidePanelContext';

const StyledLayout = styled.div`
  box-sizing: border-box;
  display: flex;
  height: 100%;
  min-height: 0;
  width: 100%;
`;

const StyledScreen = styled.div`
  flex: 1;
  height: 100%;
  min-width: 0;
`;

// Goes around a screen that has side panels. One panel shows at a time, and the
// screen makes room for it.
export const ResearchSidePanelLayout = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [openPanelId, setOpenPanelId] = useState<string | null | undefined>();
  // Neither is drawn, so neither needs a render.
  // oxlint-disable-next-line twenty/no-state-useref
  const openedBy = useRef<Element | null>(null);
  // oxlint-disable-next-line twenty/no-state-useref
  const waitsForFocus = useRef<string | null>(null);

  const openPanel = useCallback((panelId: string) => {
    openedBy.current = document.activeElement;
    waitsForFocus.current = panelId;
    setOpenPanelId(panelId);
  }, []);

  const closePanel = useCallback((panelId: string) => {
    const button = openedBy.current?.isConnected
      ? openedBy.current
      : document.querySelector(`[data-opens-panel="${panelId}"]`);
    openedBy.current = null;
    setOpenPanelId(null);
    if (button instanceof HTMLElement) {
      requestAnimationFrame(() => button.focus());
    }
  }, []);

  const takeFocus = useCallback((panelId: string) => {
    if (waitsForFocus.current !== panelId) return false;
    waitsForFocus.current = null;
    return true;
  }, []);

  const value = useMemo(
    () => ({ slot, openPanelId, openPanel, closePanel, takeFocus }),
    [slot, openPanelId, openPanel, closePanel, takeFocus],
  );

  return (
    <ResearchSidePanelContext.Provider value={value}>
      <StyledLayout data-side-panel-layout>
        <StyledScreen>{children}</StyledScreen>
        <div ref={setSlot} />
      </StyledLayout>
    </ResearchSidePanelContext.Provider>
  );
};
