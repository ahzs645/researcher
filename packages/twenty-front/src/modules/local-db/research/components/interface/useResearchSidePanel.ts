import { useContext } from 'react';
import { useMediaQuery } from 'react-responsive';

import { ResearchSidePanelContext } from '@/local-db/research/components/interface/ResearchSidePanelContext';

// Below this width the panel covers the screen as a sheet.
export const SIDE_PANEL_SHEET_WIDTH = 1100;

export const useResearchSidePanel = (
  panelId: string,
  // Shows it before anyone pressed the button, where there is room beside the
  // text.
  { isOpenAtFirst = false }: { isOpenAtFirst?: boolean } = {},
) => {
  const { openPanelId, openPanel, closePanel } = useContext(
    ResearchSidePanelContext,
  );
  const isSheet = useMediaQuery({
    query: `(max-width: ${SIDE_PANEL_SHEET_WIDTH}px)`,
  });
  const isOpen =
    openPanelId === undefined
      ? isOpenAtFirst && !isSheet
      : openPanelId === panelId;

  return {
    isOpen,
    isSheet,
    open: () => openPanel(panelId),
    close: () => closePanel(panelId),
  };
};
