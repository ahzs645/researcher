import { useEffect } from 'react';
import { isDefined } from 'twenty-shared/utils';

import { keepFocusInside } from '@/local-db/research/components/interface/keepFocusInside';
import { dialogInternalComponentState } from '@/ui/feedback/dialog-manager/states/dialogInternalComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';

// Twenty's dialogs leave the keyboard on the page behind them. On a research
// screen it moves into the dialog, stays there, and goes back afterwards.
export const ResearchDialogFocusEffect = () => {
  const { queue } = useAtomComponentStateValue(dialogInternalComponentState);
  const openDialog = queue[0];
  const dialogId = openDialog?.id;
  const title = openDialog?.title;

  useEffect(() => {
    if (!isDefined(dialogId)) return;
    const before = document.activeElement;
    let removeListener: (() => void) | undefined;
    // The dialog is drawn by a parent, which has not finished yet.
    const frame = requestAnimationFrame(() => {
      const dialog = document.getElementById(dialogId);
      if (dialog === null) return;
      if (isDefined(title)) dialog.setAttribute('aria-label', title);
      dialog.tabIndex = -1;
      dialog.style.outline = 'none';
      dialog.focus();
      const handleKeyDown = keepFocusInside(dialog);
      dialog.addEventListener('keydown', handleKeyDown);
      removeListener = () =>
        dialog.removeEventListener('keydown', handleKeyDown);
    });
    return () => {
      cancelAnimationFrame(frame);
      removeListener?.();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [dialogId, title]);

  return null;
};
