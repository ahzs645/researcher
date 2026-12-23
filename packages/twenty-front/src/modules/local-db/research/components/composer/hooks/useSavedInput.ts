import { type ChangeEvent, useRef, useState } from 'react';

import { useManuscriptDraft } from '@/local-db/research/components/composer/hooks/useManuscriptDraft';

// A text input that saves when it is left, and only if it was changed.
// `onSave` answers whether the value was stored.
export const useSavedInput = ({
  source,
  initialValue,
  onSave,
}: {
  source: string;
  initialValue: string;
  onSave: (value: string) => Promise<boolean>;
}) => {
  const [value, setValue] = useState(initialValue);
  const [savedValue, setSavedValue] = useState(initialValue);

  // Leaving the input and hiding the tab can both ask for the same save.
  // oxlint-disable-next-line twenty/no-state-useref
  const isSaving = useRef(false);

  const save = async () => {
    if (value === savedValue || isSaving.current) return;
    isSaving.current = true;
    try {
      if (await onSave(value)) setSavedValue(value);
    } finally {
      isSaving.current = false;
    }
  };

  useManuscriptDraft({ source, value, isDirty: value !== savedValue, save });

  return {
    value,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValue(event.target.value),
    onBlur: () => void save(),
  };
};
