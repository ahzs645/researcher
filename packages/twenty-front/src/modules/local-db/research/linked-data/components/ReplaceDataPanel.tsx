import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { ColumnMappingForm } from '@/local-db/research/linked-data/components/ColumnMappingForm';
import { DataChangePreview } from '@/local-db/research/linked-data/components/DataChangePreview';
import { DatasetForm } from '@/local-db/research/linked-data/components/DatasetForm';
import {
  StyledDataNotice,
  StyledDataRow,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { type ColumnMapping } from '@/local-db/research/linked-data/datasetColumns';
import {
  type DatasetDraft,
  datasetFieldsOf,
} from '@/local-db/research/linked-data/datasetFields';
import {
  describeDataError,
  usePaperDataChange,
} from '@/local-db/research/linked-data/hooks/usePaperDataChange';
import { listPapersUsingDataset } from '@/local-db/research/linked-data/paperDataStore';
import {
  type DataChange,
  type DataChangeResult,
} from '@/local-db/research/linked-data/planDataChange';

type ReplaceChange = Extract<DataChange, { kind: 'REPLACE' }>;

type ReplaceDataPanelProps = {
  dataset: { id: string; name: string; sourceNote: string };
  onClose: () => void;
};

export const ReplaceDataPanel = ({
  dataset,
  onClose,
}: ReplaceDataPanelProps) => {
  const { manuscriptId } = usePaperData();
  const { planChange, applyChange } = usePaperDataChange();
  const [change, setChange] = useState<ReplaceChange | null>(null);
  const [result, setResult] = useState<DataChangeResult | null>(null);
  const [otherPapers, setOtherPapers] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const plan = async (next: ReplaceChange) => {
    setIsBusy(true);
    try {
      const [planned, users] = await Promise.all([
        planChange(next),
        listPapersUsingDataset(getBridgeDataSource().db, dataset.id),
      ]);
      setChange(next);
      setResult(planned);
      setOtherPapers(
        users.filter(({ id }) => id !== manuscriptId).map(({ name }) => name),
      );
    } catch (error) {
      setResult({
        status: 'REFUSED',
        problems: [
          describeDataError(error, 'The changes could not be worked out.'),
        ],
      });
    } finally {
      setIsBusy(false);
    }
  };

  const takeDraft = async (draft: DatasetDraft) =>
    plan({
      kind: 'REPLACE',
      datasetId: dataset.id,
      dataset: await datasetFieldsOf(draft),
      mapping: {},
    });

  const chooseColumns = (mapping: ColumnMapping) => {
    if (change === null) return;
    void plan({ ...change, mapping: { ...change.mapping, ...mapping } });
  };

  const replace = async () => {
    if (result?.status !== 'READY') return;
    setIsBusy(true);
    const isDone = await applyChange(
      result.plan.records,
      `Replaced the data “${dataset.name}”`,
    );
    setIsBusy(false);
    if (isDone) {
      onClose();
    } else if (change !== null) {
      // What was shown no longer holds, so it is worked out again.
      await plan(change);
    }
  };

  if (result?.status === 'NEEDS_COLUMNS') {
    return (
      <ColumnMappingForm
        missing={result.missing}
        columns={result.columns}
        isBusy={isBusy}
        onSubmit={chooseColumns}
        onCancel={onClose}
      />
    );
  }
  if (result?.status === 'READY') {
    return (
      <StyledDataStack>
        <DataChangePreview plan={result.plan} otherPapers={otherPapers} />
        <StyledDataRow>
          <Button
            title={isBusy ? 'Replacing…' : 'Replace the data'}
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isBusy}
            onClick={() => void replace()}
          />
          <Button
            title="Choose other data"
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={() => setResult(null)}
          />
          <Button
            title="Cancel"
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={onClose}
          />
        </StyledDataRow>
      </StyledDataStack>
    );
  }
  return (
    <StyledDataStack>
      {result?.status === 'REFUSED' ? (
        <StyledDataNotice role="alert">
          The data were not replaced, and nothing in the paper changed.
          <ul>
            {result.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </StyledDataNotice>
      ) : null}
      <DatasetForm
        replaced={dataset}
        submitLabel={isBusy ? 'Working it out…' : 'Show what changes'}
        isBusy={isBusy}
        onSubmit={(draft) => void takeDraft(draft)}
        onCancel={onClose}
      />
    </StyledDataStack>
  );
};
