import { useEffect, useRef } from 'react';

import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';

type ManuscriptDraft = {
  source: string;
  // What was typed; each change counts as new unsaved text.
  value: unknown;
  isDirty: boolean;
  // Leave out for a form that should only save when its button is pressed.
  save?: () => unknown;
};

// Reports text that a form holds but has not stored. With `save` the text is
// also stored when the tab is hidden and when the form goes away.
export const useManuscriptDraft = ({
  source,
  value,
  isDirty,
  save,
}: ManuscriptDraft): void => {
  const { markUnsaved, clearUnsaved, isUnsaved } = useManuscriptSaveStatus();
  // The unmount and page events need the newest text, not that of the render
  // they were set up in.
  // oxlint-disable-next-line twenty/no-state-useref
  const latestSave = useRef(save);
  const canSave = save !== undefined;

  useEffect(() => {
    latestSave.current = save;
  });

  useEffect(
    () => () => {
      // Discarded text is no longer marked, so it is not saved here either.
      if (isUnsaved(source)) void latestSave.current?.();
      clearUnsaved(source);
    },
    [clearUnsaved, isUnsaved, source],
  );

  useEffect(() => {
    if (isDirty) {
      markUnsaved(source, canSave ? () => latestSave.current?.() : undefined);
    } else {
      clearUnsaved(source);
    }
  }, [canSave, clearUnsaved, isDirty, markUnsaved, source, value]);
};
