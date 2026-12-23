import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { ResearchShowMore } from '@/local-db/research/components/interface/ResearchShowMore';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { announceRecordChanges } from '@/local-db/research/announceRecordChanges';
import { DatasetForm } from '@/local-db/research/linked-data/components/DatasetForm';
import { DatasetListItem } from '@/local-db/research/linked-data/components/DatasetListItem';
import {
  StyledDataHint,
  StyledDataList,
  StyledDataRow,
  StyledDataText,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import {
  type DatasetDraft,
  datasetFieldsOf,
} from '@/local-db/research/linked-data/datasetFields';
import { useCreateOneRecord } from '@/object-record/hooks/useCreateOneRecord';
import { useUpdateOneRecord } from '@/object-record/hooks/useUpdateOneRecord';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

const byName = (
  first: { name?: string | null },
  second: { name?: string | null },
) => (first.name ?? '').localeCompare(second.name ?? '');

export const PaperDatasetsCard = () => {
  const { datasets: currentDatasets, allDatasets } = usePaperData();
  // The list stands while the data are read again, which a change in another
  // tab does. Without it, a form that is open here would close.
  const [readDatasets, setReadDatasets] = useState(currentDatasets);
  if (currentDatasets !== undefined && currentDatasets !== readDatasets) {
    setReadDatasets(currentDatasets);
  }
  const datasets = currentDatasets ?? readDatasets;
  const { createOneRecord } = useCreateOneRecord({
    objectNameSingular: 'dataset',
  });
  const { updateOneRecord } = useUpdateOneRecord();
  const { enqueueErrorSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasAdded, setHasAdded] = useState(false);
  const usedIds = new Set(datasets?.map(({ id }) => id));
  const others = allDatasets.filter(({ id }) => !usedIds.has(id)).sort(byName);

  const addDataset = async (draft: DatasetDraft) => {
    setIsSaving(true);
    try {
      const created = await createOneRecord(await datasetFieldsOf(draft));
      announceRecordChanges([{ objectName: 'dataset', id: created.id }]);
      setHasAdded(true);
      setIsAdding(false);
      enqueueSuccessSnackBar({
        message:
          'Data added. Make a number from them here, or link a chart to them under Assets.',
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not add the data' });
    } finally {
      setIsSaving(false);
    }
  };

  const saveDetails = async (
    datasetId: string,
    details: Record<string, string>,
  ) => {
    try {
      await updateOneRecord({
        objectNameSingular: 'dataset',
        idToUpdate: datasetId,
        updateOneRecordInput: details,
      });
    } catch {
      enqueueErrorSnackBar({ message: 'Could not save the details' });
    }
  };

  return (
    <StyledExportCard>
      <StyledExportCardHeader>
        <StyledExportCardTitle>Data tables</StyledExportCardTitle>
        <StyledExportCardDescription>
          The tables behind the charts and numbers of this paper. Replace one,
          and everything linked to it is worked out again.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      {datasets === undefined ? (
        <StyledDataHint role="status">Reading the data…</StyledDataHint>
      ) : datasets.length === 0 ? (
        <StyledDataText>This paper uses no data yet.</StyledDataText>
      ) : (
        <StyledDataList>
          {[...datasets].sort(byName).map((dataset) => (
            <DatasetListItem
              key={dataset.id}
              dataset={dataset}
              isUsedHere
              onSaveDetails={saveDetails}
            />
          ))}
        </StyledDataList>
      )}
      {isAdding ? (
        <DatasetForm
          submitLabel={isSaving ? 'Adding…' : 'Add data'}
          isBusy={isSaving}
          onSubmit={(draft) => void addDataset(draft)}
          onCancel={() => setIsAdding(false)}
        />
      ) : (
        <StyledDataRow>
          <Button
            title="Add data…"
            variant="secondary"
            size="medium"
            onClick={() => setIsAdding(true)}
          />
        </StyledDataRow>
      )}
      {others.length > 0 ? (
        // Open where someone has just put data in it.
        <ResearchShowMore
          key={String(hasAdded)}
          id={hasAdded ? 'added-data' : 'other-data'}
          what={`${others.length} ${others.length === 1 ? 'table' : 'tables'} this paper does not use yet`}
          isShownAtFirst={hasAdded || datasets?.length === 0}
        >
          <StyledDataList>
            {others.map((dataset) => (
              <DatasetListItem
                key={dataset.id}
                dataset={dataset}
                isUsedHere={false}
                onSaveDetails={saveDetails}
              />
            ))}
          </StyledDataList>
        </ResearchShowMore>
      ) : null}
    </StyledExportCard>
  );
};
