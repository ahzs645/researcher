import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider as JotaiProvider } from 'jotai';

import { ResearchDialogFocusEffect } from '@/local-db/research/components/interface/ResearchDialogFocusEffect';
import { DialogManager } from '@/ui/feedback/dialog-manager/components/DialogManager';
import { DialogComponentInstanceContext } from '@/ui/feedback/dialog-manager/contexts/DialogComponentInstanceContext';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';

const DeleteButton = ({ onDelete }: { onDelete: () => void }) => {
  const { enqueueDialog } = useDialogManager();
  return (
    <button
      onClick={() =>
        enqueueDialog({
          title: 'Delete it?',
          buttons: [
            { title: 'Cancel' },
            { title: 'Delete', role: 'confirm', onClick: onDelete },
          ],
        })
      }
    >
      Remove
    </button>
  );
};

const openDialog = async () => {
  const onDelete = jest.fn();
  render(
    <JotaiProvider>
      <DialogComponentInstanceContext.Provider
        value={{ instanceId: 'dialog-manager' }}
      >
        <DialogManager>
          <ResearchDialogFocusEffect />
          <DeleteButton onDelete={onDelete} />
        </DialogManager>
      </DialogComponentInstanceContext.Provider>
    </JotaiProvider>,
  );
  const opener = screen.getByRole('button', { name: 'Remove' });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Delete it?' });
  await waitFor(() => expect(dialog).toHaveFocus());
  return { dialog, onDelete, opener };
};

describe('ResearchDialogFocusEffect', () => {
  it('moves the focus in, keeps it there and gives it back', async () => {
    const { dialog, opener } = await openDialog();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    const cancel = dialog.querySelectorAll('button')[0];
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(dialog.querySelectorAll('button')[1]).toHaveFocus();
    fireEvent.click(cancel);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('does not take Enter on Cancel for the main action', async () => {
    const { dialog, onDelete } = await openDialog();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(onDelete).not.toHaveBeenCalled();
  });
});
