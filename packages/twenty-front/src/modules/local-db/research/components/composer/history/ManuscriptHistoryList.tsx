import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import {
  formatSavePointTime,
  savePointName,
} from '@/local-db/research/components/composer/history/manuscriptHistoryLabels';
import {
  SAVE_POINT_KIND_LABELS,
  summarizeSavePoint,
} from '@/local-db/research/history/researchHistorySummary';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';

type ManuscriptHistoryListProps = {
  // Newest first.
  savePoints: SavePoint[];
  isBusy: boolean;
  onCompare: (savePoint: SavePoint) => void;
  onRestore: (savePoint: SavePoint) => void;
};

const PAGE_SIZE = 25;

const StyledList = styled.ol`
  display: flex;
  flex-direction: column;
  list-style: none;
  margin: 0;
  padding: 0;
`;

const StyledItem = styled.li`
  align-items: center;
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[3]} 0;
`;

const StyledDescription = styled.div`
  display: flex;
  flex: 1 1 260px;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[1]};
  min-width: 0;
  overflow-wrap: anywhere;
`;

const StyledName = styled.span<{ isManual: boolean }>`
  color: ${({ isManual }) =>
    isManual
      ? themeCssVariables.font.color.primary
      : themeCssVariables.font.color.secondary};
  font-size: ${themeCssVariables.font.size.md};
  font-weight: ${({ isManual }) =>
    isManual
      ? themeCssVariables.font.weight.medium
      : themeCssVariables.font.weight.regular};
`;

const StyledMeta = styled.span`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: ${themeCssVariables.font.size.xs};
`;

const StyledActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ManuscriptHistoryList = ({
  savePoints,
  isBusy,
  onCompare,
  onRestore,
}: ManuscriptHistoryListProps) => {
  const [shownCount, setShownCount] = useState(PAGE_SIZE);

  return (
    <StyledExportCard aria-labelledby="history-list-title">
      <StyledExportCardHeader>
        <StyledExportCardTitle id="history-list-title">
          Save points
        </StyledExportCardTitle>
        <StyledExportCardDescription>
          {savePoints.length === 0
            ? 'None yet. Save this version to start the history of this paper.'
            : 'Newest first. Compare shows what changed between a save point and the paper now, and lets you bring back one section or figure.'}
        </StyledExportCardDescription>
      </StyledExportCardHeader>
      {savePoints.length > 0 ? (
        <StyledList>
          {savePoints.slice(0, shownCount).map((savePoint, index) => {
            const name = savePointName(savePoint);
            return (
              <StyledItem key={savePoint.id}>
                <StyledDescription>
                  <StyledName isManual={savePoint.kind === 'MANUAL'}>
                    {name}
                  </StyledName>
                  <StyledMeta>
                    <time dateTime={savePoint.createdAt}>
                      {formatSavePointTime(savePoint.createdAt)}
                    </time>
                    {' · '}
                    {SAVE_POINT_KIND_LABELS[savePoint.kind]}
                  </StyledMeta>
                  <StyledMeta>
                    {summarizeSavePoint(savePoint, savePoints[index + 1])}
                  </StyledMeta>
                </StyledDescription>
                <StyledActions>
                  <Button
                    title="Compare"
                    ariaLabel={`Compare ${name} with the paper now`}
                    variant="secondary"
                    size="small"
                    disabled={isBusy}
                    onClick={() => onCompare(savePoint)}
                  />
                  <Button
                    title="Restore…"
                    ariaLabel={`Restore the paper from ${name}`}
                    variant="secondary"
                    size="small"
                    disabled={isBusy}
                    onClick={() => onRestore(savePoint)}
                  />
                </StyledActions>
              </StyledItem>
            );
          })}
        </StyledList>
      ) : null}
      {savePoints.length > shownCount ? (
        <div>
          <Button
            title={`Show older (${savePoints.length - shownCount})`}
            variant="secondary"
            size="small"
            onClick={() => setShownCount((count) => count + PAGE_SIZE)}
          />
        </div>
      ) : null}
    </StyledExportCard>
  );
};
