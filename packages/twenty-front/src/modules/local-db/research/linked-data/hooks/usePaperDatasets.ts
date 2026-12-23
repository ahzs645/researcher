import { useMemo } from 'react';
import { isDefined } from 'twenty-shared/utils';

import { type LinkedDataset } from '@/local-db/research/linked-data/namedValues';
import { paperDatasetIds } from '@/local-db/research/linked-data/paperDatasetIds';
import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';

const DATASET_NAMES_GQL = {
  id: true,
  name: true,
  sourceFileName: true,
  dataDate: true,
};

const DATASET_TABLE_GQL = {
  ...DATASET_NAMES_GQL,
  dataTable: true,
  dataGrid: true,
  sourceNote: true,
  contentHash: true,
};

// The usual limit would leave some out, and one left out reads as deleted.
const DATASET_LIMIT = 1000;

export type PaperDatasets = {
  // With their tables: the ones this paper uses. Undefined while they are
  // read, so that nothing is called out of date in the meantime.
  used: LinkedDataset[] | undefined;
  // By name only: all there are in the workspace.
  all: Omit<LinkedDataset, 'dataTable' | 'dataGrid'>[];
};

export const usePaperDatasets = (
  manuscript: Readonly<Record<string, unknown>> | undefined,
  figures: ReadonlyArray<Readonly<Record<string, unknown>>>,
): PaperDatasets => {
  // As one text, so that editing the paper does not read its data again.
  const usedIdList = useMemo(
    () => paperDatasetIds(manuscript, figures).sort().join(),
    [manuscript, figures],
  );
  const usedIds = usedIdList === '' ? [] : usedIdList.split(',');
  const hasUsedDatasets = usedIds.length > 0;
  const isPaperOpen = isDefined(manuscript);
  const { records: allRecords } = useFindManyRecords({
    objectNameSingular: 'dataset',
    recordGqlFields: DATASET_NAMES_GQL,
    limit: DATASET_LIMIT,
    skip: !isPaperOpen,
  });
  const { records: usedRecords, loading } = useFindManyRecords({
    objectNameSingular: 'dataset',
    recordGqlFields: DATASET_TABLE_GQL,
    filter: { id: { in: usedIds } },
    limit: DATASET_LIMIT,
    skip: !isPaperOpen || !hasUsedDatasets,
  });

  return useMemo(
    () => ({
      used: !hasUsedDatasets
        ? []
        : loading === true
          ? undefined
          : (usedRecords as unknown as LinkedDataset[]),
      all: allRecords as unknown as PaperDatasets['all'],
    }),
    [allRecords, hasUsedDatasets, loading, usedRecords],
  );
};
