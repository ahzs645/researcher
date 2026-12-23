import { createContext } from 'react';

type ResearchSidePanelContextValue = {
  // Where the open panel is drawn, beside the screen.
  slot: HTMLElement | null;
  // Undefined until the author opened or closed one.
  openPanelId: string | null | undefined;
  openPanel: (panelId: string) => void;
  closePanel: (panelId: string) => void;
  // True once, for the panel that was opened by a button.
  takeFocus: (panelId: string) => boolean;
};

export const ResearchSidePanelContext =
  createContext<ResearchSidePanelContextValue>({
    slot: null,
    openPanelId: undefined,
    openPanel: () => {},
    closePanel: () => {},
    takeFocus: () => false,
  });
