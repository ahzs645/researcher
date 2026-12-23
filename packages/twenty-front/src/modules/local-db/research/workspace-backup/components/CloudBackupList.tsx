import { styled } from '@linaria/react';
import { useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { type CloudBackupFile } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import {
  StyledCloudNote,
  StyledCloudSection,
} from '@/local-db/research/workspace-backup/components/CloudBackupStyles';
import {
  describeOrigin,
  formatFileSize,
} from '@/local-db/research/workspace-backup/utils/describeCloudBackup';
import { formatBackupTime } from '@/local-db/research/workspace-backup/utils/describeImport';

type CloudBackupListProps = {
  files: CloudBackupFile[];
  ownBrowserId?: string;
  isBusy: boolean;
  onOpen: (file: CloudBackupFile) => void;
};

const FIRST_SHOWN = 5;

const StyledList = styled.ul`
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
  gap: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[3]};
  justify-content: space-between;
  padding: ${themeCssVariables.spacing[2]} 0;
`;

const StyledDescription = styled.div`
  color: ${themeCssVariables.font.color.primary};
  flex: 1 1 200px;
  font-size: ${themeCssVariables.font.size.sm};
  min-width: 0;
`;

export const CloudBackupList = ({
  files,
  ownBrowserId,
  isBusy,
  onOpen,
}: CloudBackupListProps) => {
  const [isShowingAll, setIsShowingAll] = useState(false);
  const shown = isShowingAll ? files : files.slice(0, FIRST_SHOWN);

  return (
    <StyledCloudSection>
      <h3>Backups in Google Drive</h3>
      {files.length === 0 ? (
        <StyledCloudNote>
          None yet. The app lists only the backups it made with this client ID.
        </StyledCloudNote>
      ) : (
        <StyledList>
          {shown.map((file) => (
            <StyledItem key={file.id}>
              <StyledDescription>
                {formatBackupTime(file.createdAt)}
                <StyledCloudNote>
                  {formatFileSize(file.size)}, from{' '}
                  {describeOrigin(file, ownBrowserId)}
                  {file.isWhole ? '' : '. Did not arrive whole'}
                </StyledCloudNote>
              </StyledDescription>
              <Button
                title="Restore or merge…"
                ariaLabel={`Restore or merge the backup of ${formatBackupTime(file.createdAt)}`}
                variant="secondary"
                size="medium"
                disabled={isBusy || !file.isWhole}
                onClick={() => onOpen(file)}
              />
            </StyledItem>
          ))}
        </StyledList>
      )}
      {files.length > shown.length ? (
        <div>
          <Button
            title={`Show all ${files.length}`}
            variant="tertiary"
            size="small"
            onClick={() => setIsShowingAll(true)}
          />
        </div>
      ) : null}
    </StyledCloudSection>
  );
};
