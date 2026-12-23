import { type ReactNode } from 'react';

import { REFERENCE_FORM_SOURCE } from '@/local-db/research/components/composer/references/ManuscriptReferenceEditor';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { ResearchSidePanel } from '@/local-db/research/components/interface/ResearchSidePanel';
import { useDialogManager } from '@/ui/feedback/dialog-manager/hooks/useDialogManager';

type ManuscriptReferenceFormPanelProps = {
  panelId: string;
  title: string;
  subject?: string;
  onClose: () => void;
  children: ReactNode;
};

// Asks before it drops what was typed: this form only saves with its button.
export const useLeaveReferenceForm = () => {
  const { isUnsaved } = useManuscriptSaveStatus();
  const { enqueueDialog } = useDialogManager();
  return (leave: () => void) => {
    if (!isUnsaved(REFERENCE_FORM_SOURCE)) {
      leave();
      return;
    }
    enqueueDialog({
      title: 'Unsaved changes',
      message: 'This reference has changes that are not saved. Discard them?',
      buttons: [
        { title: 'Keep editing' },
        {
          title: 'Discard changes',
          accent: 'danger',
          role: 'confirm',
          onClick: leave,
        },
      ],
    });
  };
};

export const ManuscriptReferenceFormPanel = ({
  panelId,
  title,
  subject,
  onClose,
  children,
}: ManuscriptReferenceFormPanelProps) => {
  const leaveReferenceForm = useLeaveReferenceForm();
  return (
    <ResearchSidePanel
      panelId={panelId}
      title={title}
      subject={subject}
      isWide
      onRequestClose={() => leaveReferenceForm(onClose)}
    >
      {children}
    </ResearchSidePanel>
  );
};
