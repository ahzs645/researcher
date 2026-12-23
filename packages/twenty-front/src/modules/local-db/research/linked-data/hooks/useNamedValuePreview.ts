import { useEffect, useState } from 'react';

import { loadLinkedDataTools } from '@/local-db/research/linked-data/chartTools';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  evaluateNamedValues,
  type LinkedDataset,
  type ValueState,
} from '@/local-db/research/linked-data/namedValues';
import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import { calculateNamedValue } from '@/local-db/research/linked-data/planDataChange';

export type NamedValuePreview =
  | { status: 'WORKING' }
  | { status: 'PROBLEM'; problem: string }
  | { status: 'READY'; value: NamedValue; state: ValueState };

// What a number being defined would print, worked out the way it is stored.
export const useNamedValuePreview = (
  draft: NamedValue,
  datasets: LinkedDataset[],
  // The name it had, when an existing number is being changed.
  previousName: string | undefined,
): NamedValuePreview => {
  const { figures, text } = usePaperData();
  const signature = JSON.stringify(draft);
  const [worked, setWorked] = useState<{
    signature: string;
    preview: NamedValuePreview;
  } | null>(null);

  useEffect(() => {
    let isActive = true;
    const setPreview = (preview: NamedValuePreview) =>
      setWorked({ signature, preview });
    void loadLinkedDataTools()
      .then((tools) => {
        if (!isActive) return;
        const result = calculateNamedValue(draft, {
          figures,
          datasets,
          tools,
        });
        if ('problem' in result) {
          setPreview({ status: 'PROBLEM', problem: result.problem });
          return;
        }
        const others = text.values.filter(
          ({ name }) => name !== previousName && name !== draft.name,
        );
        const state = evaluateNamedValues({
          values: [...others, result.value],
          figures,
          datasets,
        }).get(draft.name);
        setPreview(
          state === undefined
            ? { status: 'WORKING' }
            : state.status === 'MISSING'
              ? { status: 'PROBLEM', problem: state.reason }
              : { status: 'READY', value: result.value, state },
        );
      })
      .catch(() => {
        if (isActive) {
          setPreview({
            status: 'PROBLEM',
            problem: 'This could not be worked out.',
          });
        }
      });
    return () => {
      isActive = false;
    };
    // The signature stands for the draft, which is a new object each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, datasets, figures, text, previousName]);

  // What was worked out before the last change is not what would be saved.
  return worked?.signature === signature
    ? worked.preview
    : { status: 'WORKING' };
};
