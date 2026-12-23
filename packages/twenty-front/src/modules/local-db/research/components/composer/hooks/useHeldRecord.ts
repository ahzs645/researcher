import { useEffect, useMemo, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { subscribeToWorkspaceRefresh } from '@/local-db/data-source/workspaceRefresh';
import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';

// Text is still being saved for a moment after its form is gone.
const RELEASE_DELAY_IN_MS = 5000;

// For a form that keeps its own copy of a record. A save is then compared with
// the values the form opened with, so a change made in another tab since is
// noticed even when the record was read again behind the form. `formVersion`
// goes up when the form takes over the record's values again.
export const useHeldRecord = <TRecord extends { id: string }>(
  objectName: string,
  record: TRecord | undefined,
  formVersion: unknown = 0,
): void => {
  const opened = useMemo(
    () => record,
    // The record itself is left out: it changes behind the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formVersion],
  );

  useEffect(() => {
    if (opened === undefined) return;
    const { release } = getBridgeDataSource().holdBase(objectName, opened.id, {
      ...opened,
    });
    return () => {
      setTimeout(release, RELEASE_DELAY_IN_MS);
    };
  }, [objectName, opened]);
};

// Goes up when one of these records was changed from elsewhere. Use it in the
// `key` of a form so the form opens again on the new values. It waits while
// text is unsaved: that text decides first.
export const useRefreshCount = (recordIds: string[]): number => {
  const { getState } = useManuscriptSaveStatus();
  const [refreshCount, setRefreshCount] = useState(0);
  const idList = recordIds.join(',');

  useEffect(
    () =>
      subscribeToWorkspaceRefresh((refreshedIds) => {
        if (getState() === 'unsaved' || getState() === 'failed') return;
        if (idList.split(',').some((id) => refreshedIds.has(id))) {
          setRefreshCount((count) => count + 1);
        }
      }),
    [getState, idList],
  );

  return refreshCount;
};
