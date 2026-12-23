import { useEffect, useMemo, useState } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';

const NO_DATASETS: LinkedDataset[] = [];

// The datasets of the paper and one it does not use yet, for a form that is
// about to link it.
export const useDatasetTables = (chosenId: string | undefined) => {
  const { datasets = NO_DATASETS } = usePaperData();
  const [read, setRead] = useState<LinkedDataset | null>(null);
  const isKnown =
    chosenId === undefined ||
    chosenId === '' ||
    datasets.some(({ id }) => id === chosenId);

  useEffect(() => {
    if (isKnown) return;
    let isActive = true;
    void getBridgeDataSource()
      .db.table('dataset')
      .get(chosenId)
      .then((record: LinkedDataset | undefined) => {
        if (isActive) setRead(record ?? null);
      });
    return () => {
      isActive = false;
    };
  }, [chosenId, isKnown]);

  return useMemo(
    () =>
      isKnown || read === null || read.id !== chosenId
        ? datasets
        : [...datasets, read],
    [chosenId, datasets, isKnown, read],
  );
};
