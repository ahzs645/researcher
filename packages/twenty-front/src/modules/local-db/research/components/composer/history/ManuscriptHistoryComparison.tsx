import { styled } from '@linaria/react';
import { useEffect, useRef, useState } from 'react';
import { Button, type SelectOption } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { ManuscriptHistoryRecordChange } from '@/local-db/research/components/composer/history/ManuscriptHistoryRecordChange';
import {
  formatSavePointTime,
  savePointName,
} from '@/local-db/research/components/composer/history/manuscriptHistoryLabels';
import {
  CURRENT_PAPER,
  useManuscriptComparison,
} from '@/local-db/research/components/composer/history/useManuscriptComparison';
import {
  type RecordChange,
  SHARED_CHART_STYLE_FIELD,
} from '@/local-db/research/history/researchHistoryCompare';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import {
  DATASET_OBJECT_NAME,
  JOURNAL_TEMPLATE_OBJECT_NAME,
} from '@/local-db/research/history/researchHistoryPaperRecords';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';
import { Select } from '@/ui/input/components/Select';

type ManuscriptHistoryComparisonProps = {
  manuscriptId: string;
  savePoints: SavePoint[];
  initialBeforeId: string;
  paperVersion: number;
  isBusy: boolean;
  onRestoreRecord: (savePoint: SavePoint, change: RecordChange) => void;
  onRestorePaper: (savePoint: SavePoint) => void;
  onClose: () => void;
};

// With more changes than this the cards start closed, so a long comparison
// opens as an overview and no chart is drawn before it is looked at.
const OPEN_CHANGES_LIMIT = 6;

const PART_NAMES: Record<string, string> = {
  manuscript: 'the paper details',
  manuscriptSection: 'this section',
  figure: 'this figure',
  reference: 'this reference',
  dataset: 'these data',
};

// The figure itself is the same. Its look comes back with the paper details.
const isOnlySharedStyle = ({ status, move, fields }: RecordChange): boolean =>
  status === 'CHANGED' &&
  move === undefined &&
  fields.every(({ field }) => field === SHARED_CHART_STYLE_FIELD);

const StyledControls = styled.div`
  align-items: flex-end;
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledGroup = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  min-width: 0;

  & h3 {
    color: ${themeCssVariables.font.color.secondary};
    font-size: ${themeCssVariables.font.size.sm};
    font-weight: ${themeCssVariables.font.weight.semiBold};
    margin: 0;
  }
`;

const StyledStatus = styled.p`
  color: ${themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.sm};
  margin: 0;
`;

export const ManuscriptHistoryComparison = ({
  manuscriptId,
  savePoints,
  initialBeforeId,
  paperVersion,
  isBusy,
  onRestoreRecord,
  onRestorePaper,
  onClose,
}: ManuscriptHistoryComparisonProps) => {
  const [beforeId, setBeforeId] = useState(initialBeforeId);
  const [afterId, setAfterId] = useState(CURRENT_PAPER);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const state = useManuscriptComparison(
    manuscriptId,
    beforeId,
    afterId,
    paperVersion,
  );

  // This view replaces the list, so the keyboard and a screen reader move too.
  useEffect(() => titleRef.current?.focus(), []);

  const options: SelectOption<string>[] = [
    { value: CURRENT_PAPER, label: 'The paper now' },
    ...savePoints.map((savePoint) => ({
      value: savePoint.id,
      label: `${savePointName(savePoint)} · ${formatSavePointTime(savePoint.createdAt)}`,
    })),
  ];
  // What can be put back comes from the older choice, or from the other one
  // when that is the paper itself.
  const sourceSide = beforeId === CURRENT_PAPER ? 'after' : 'before';
  const source = savePoints.find(
    ({ id }) => id === (sourceSide === 'before' ? beforeId : afterId),
  );
  const groups = state.status === 'READY' ? state.comparison.groups : [];
  const changeCount = groups.reduce(
    (sum, { changes }) => sum + changes.length,
    0,
  );

  return (
    <StyledExportCard aria-labelledby="history-compare-title">
      <StyledExportCardHeader>
        <StyledExportCardTitle
          id="history-compare-title"
          ref={titleRef}
          tabIndex={-1}
        >
          Compare versions
        </StyledExportCardTitle>
        <StyledExportCardDescription>
          Green, underlined words were added and red, struck words were removed
          on the way from the first version to the second.
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      <StyledControls>
        <Select
          dropdownId="history-compare-before"
          label="From"
          fullWidth
          options={options}
          value={beforeId}
          onChange={setBeforeId}
        />
        <Select
          dropdownId="history-compare-after"
          label="To"
          fullWidth
          options={options}
          value={afterId}
          onChange={setAfterId}
        />
      </StyledControls>
      <StyledActions>
        <Button
          title="Back to save points"
          variant="secondary"
          size="medium"
          onClick={onClose}
        />
        {source !== undefined ? (
          <Button
            title="Restore whole paper…"
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={() => onRestorePaper(source)}
          />
        ) : null}
      </StyledActions>
      <StyledStatus role={state.status === 'FAILED' ? 'alert' : 'status'}>
        {state.status === 'LOADING'
          ? 'Comparing…'
          : state.status === 'FAILED'
            ? describeHistoryError(state.error)
            : changeCount === 0
              ? 'These two versions are the same.'
              : `${changeCount} part${changeCount === 1 ? '' : 's'} of the paper differ${changeCount === 1 ? 's' : ''}.`}
      </StyledStatus>
      {state.status === 'READY'
        ? groups.map(({ objectName, label, changes }) => (
            <StyledGroup key={objectName} aria-label={label}>
              <h3>{label}</h3>
              {objectName === JOURNAL_TEMPLATE_OBJECT_NAME ? (
                <StyledStatus>
                  Other papers may use this format too, so a restore leaves it
                  as it is now.
                </StyledStatus>
              ) : null}
              {objectName === DATASET_OBJECT_NAME ? (
                <StyledStatus>
                  Other papers may use these data too, so restoring the whole
                  paper leaves them as they are now. Restore them here if you
                  want them back.
                </StyledStatus>
              ) : null}
              {changes.map((change) => {
                const isRestorable =
                  source !== undefined &&
                  change[sourceSide] !== undefined &&
                  !isOnlySharedStyle(change) &&
                  objectName !== JOURNAL_TEMPLATE_OBJECT_NAME;
                const partName = PART_NAMES[objectName] ?? 'this part';
                return (
                  <ManuscriptHistoryRecordChange
                    key={`${beforeId}-${afterId}-${change.recordId}`}
                    change={change}
                    chartStyles={state.comparison.chartStyles}
                    isOpenAtFirst={changeCount <= OPEN_CHANGES_LIMIT}
                    isBusy={isBusy}
                    restoreLabel={
                      change.status === 'REMOVED'
                        ? `Bring back ${partName}…`
                        : `Restore ${partName}…`
                    }
                    onRestore={
                      isRestorable
                        ? () => onRestoreRecord(source, change)
                        : undefined
                    }
                  />
                );
              })}
            </StyledGroup>
          ))
        : null}
    </StyledExportCard>
  );
};
