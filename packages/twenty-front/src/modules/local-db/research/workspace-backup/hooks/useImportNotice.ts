import { useEffect } from 'react';

import { takeImportNotice } from '@/local-db/research/workspace-backup/utils/importNotice';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

export const useImportNotice = () => {
  const { enqueueSuccessSnackBar } = useSnackBar();

  useEffect(() => {
    const message = takeImportNotice();
    if (message !== null) enqueueSuccessSnackBar({ message });
  }, [enqueueSuccessSnackBar]);
};
