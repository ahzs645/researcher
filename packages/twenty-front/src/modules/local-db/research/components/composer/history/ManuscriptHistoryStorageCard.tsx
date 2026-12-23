import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { formatFileSize } from '@/file/utils/formatFileSize';
import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type ManuscriptHistory } from '@/local-db/research/components/composer/history/useManuscriptHistory';

type ManuscriptHistoryStorageCardProps = {
  history: ManuscriptHistory;
  removableCount: number;
  isBusy: boolean;
  onRemove: () => void;
};

const BYTES_PER_GIGABYTE = 1024 ** 3;

const StyledFacts = styled.dl`
  color: ${themeCssVariables.font.color.primary};
  display: grid;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[4]};
  grid-template-columns: max-content minmax(0, 1fr);
  margin: 0;

  & dt {
    color: ${themeCssVariables.font.color.secondary};
  }

  & dd {
    margin: 0;
  }
`;

const describeSize = ({
  records,
  images,
}: {
  records: number;
  images: number;
}) => `${formatFileSize(records + images)} (images ${formatFileSize(images)})`;

export const ManuscriptHistoryStorageCard = ({
  history: { usage, browserStorage },
  removableCount,
  isBusy,
  onRemove,
}: ManuscriptHistoryStorageCardProps) => (
  <StyledExportCard aria-labelledby="history-storage-title">
    <StyledExportCardHeader>
      <StyledExportCardTitle id="history-storage-title">
        Storage
      </StyledExportCardTitle>
      <StyledExportCardDescription>
        History is kept in this browser only. An image or a section that did not
        change is stored once, however many save points hold it.
      </StyledExportCardDescription>
    </StyledExportCardHeader>
    <StyledFacts>
      <dt>This paper</dt>
      <dd>
        {usage.savePointCount} save point
        {usage.savePointCount === 1 ? '' : 's'}, {describeSize(usage.size)}
      </dd>
      <dt>All papers</dt>
      <dd>{describeSize(usage.totalSize)}</dd>
      {browserStorage !== null ? (
        <>
          <dt>This site in total</dt>
          <dd>
            {formatFileSize(browserStorage.usage)} of about{' '}
            {(browserStorage.quota / BYTES_PER_GIGABYTE).toFixed(1)} GB the
            browser allows
          </dd>
        </>
      ) : null}
    </StyledFacts>
    {removableCount > 0 ? (
      <div>
        <Button
          title={`Remove ${removableCount} older automatic save point${removableCount === 1 ? '' : 's'}…`}
          variant="secondary"
          size="medium"
          disabled={isBusy}
          onClick={onRemove}
        />
      </div>
    ) : (
      <StyledExportCardDescription>
        Nothing is removed by itself. Once there are more than ten automatic
        save points, you can remove the older ones here. The ones you saved
        yourself always stay.
      </StyledExportCardDescription>
    )}
  </StyledExportCard>
);
