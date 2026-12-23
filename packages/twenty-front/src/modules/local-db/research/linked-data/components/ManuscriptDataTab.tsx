import { Button } from 'twenty-ui/input';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { DataUpdateCard } from '@/local-db/research/linked-data/components/DataUpdateCard';
import { PaperDatasetsCard } from '@/local-db/research/linked-data/components/PaperDatasetsCard';
import {
  StyledDataNotice,
  StyledDataRow,
  StyledDataStack,
} from '@/local-db/research/linked-data/components/paperDataStyles';
import { usePaperData } from '@/local-db/research/linked-data/components/PaperDataContext';
import { PaperNumbersCard } from '@/local-db/research/linked-data/components/PaperNumbersCard';
import { usePaperDataChange } from '@/local-db/research/linked-data/hooks/usePaperDataChange';

export const ManuscriptDataTab = () => {
  const { lastChange } = usePaperData();
  const { isAvailable, undo } = usePaperDataChange();

  if (!isAvailable) {
    return (
      <StyledExportCard>
        <StyledExportCardTitle>
          Linked data are not available here
        </StyledExportCardTitle>
        <StyledExportCardDescription>
          They need papers kept in this browser, and this workspace keeps its
          papers on a server.
        </StyledExportCardDescription>
      </StyledExportCard>
    );
  }
  return (
    <StyledDataStack>
      {lastChange !== null ? (
        <StyledDataNotice role="status">
          <StyledDataRow>
            <span>{lastChange.summary}.</span>
            <Button
              title="Undo"
              variant="secondary"
              size="medium"
              onClick={() => void undo(lastChange.changed)}
            />
          </StyledDataRow>
        </StyledDataNotice>
      ) : null}
      <DataUpdateCard />
      <PaperDatasetsCard />
      <PaperNumbersCard />
    </StyledDataStack>
  );
};
