import { styled } from '@linaria/react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  type CloudBackup,
  type CloudBackupSnapshot,
} from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import { type CloudBackupFile } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import {
  StyledCloudActions,
  StyledCloudError,
  StyledCloudText,
} from '@/local-db/research/workspace-backup/components/CloudBackupStyles';
import {
  describeCloudActivity,
  describeCloudFailure,
  describeOrigin,
} from '@/local-db/research/workspace-backup/utils/describeCloudBackup';
import { formatBackupTime } from '@/local-db/research/workspace-backup/utils/describeImport';

type CloudBackupNoticesProps = {
  cloudBackup: CloudBackup;
  snapshot: CloudBackupSnapshot;
  isBusy: boolean;
  onOpen: (file: CloudBackupFile) => void;
};

const StyledQuestion = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.sm};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding: ${themeCssVariables.spacing[3]};
`;

export const CloudBackupNotices = ({
  cloudBackup,
  snapshot: {
    activity,
    error,
    isConnected,
    remark,
    settings,
    stoppedUpload,
    unseen,
  },
  isBusy,
  onOpen,
}: CloudBackupNoticesProps) => (
  <>
    {activity !== null ? (
      <StyledCloudActions>
        <StyledCloudText role="status">
          {describeCloudActivity(activity)}
        </StyledCloudText>
        {activity.kind === 'CONNECTING' ? (
          <Button
            title="Cancel"
            variant="tertiary"
            size="small"
            onClick={cloudBackup.cancelConnecting}
          />
        ) : null}
      </StyledCloudActions>
    ) : null}

    {error !== null ? (
      <StyledCloudError role="alert">
        {describeCloudFailure(error, window.location.origin)}
      </StyledCloudError>
    ) : null}

    {stoppedUpload !== null && activity === null ? (
      <StyledCloudActions>
        <StyledCloudText>
          {stoppedUpload.percent === 0
            ? 'The backup was not sent yet. It waits in this tab.'
            : `Saving stopped at ${stoppedUpload.percent}%. It can carry on from there as long as this tab stays open.`}
        </StyledCloudText>
        {isConnected ? (
          <Button
            title="Carry on saving"
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={() => void cloudBackup.continueUpload()}
          />
        ) : null}
        <Button
          title="Stop saving"
          variant="tertiary"
          size="small"
          onClick={cloudBackup.dropUpload}
        />
      </StyledCloudActions>
    ) : null}

    {unseen.length > 0 && activity === null ? (
      <StyledQuestion role="alert">
        <StyledCloudText>
          Nothing was saved yet. Google Drive holds{' '}
          {unseen.length === 1
            ? 'a backup that this browser has not seen: '
            : 'backups that this browser has not seen: '}
          {unseen
            .map(
              (file) =>
                `${formatBackupTime(file.createdAt)} from ${describeOrigin(file, settings?.browserId)}`,
            )
            .join('; ')}
          . Merge it first, so that one backup holds everything. You see what
          changes before anything is written.
        </StyledCloudText>
        <StyledCloudActions>
          <Button
            title="Merge first…"
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isBusy}
            onClick={() => onOpen(unseen[0])}
          />
          <Button
            title="Save without merging"
            variant="secondary"
            size="medium"
            disabled={isBusy}
            onClick={() => void cloudBackup.save({ ignoresUnseen: true })}
          />
        </StyledCloudActions>
      </StyledQuestion>
    ) : null}

    {remark !== null && activity === null ? (
      <StyledCloudText role="status">
        {[
          'Saved to Google Drive, and checked.',
          ...(remark.isNewFolder
            ? [
                'The folder “Researcher backups” was gone, so a new one was made. If you deleted the old one, its backups are in Drive’s trash for 30 days.',
              ]
            : []),
          ...(remark.isTidyingFailed
            ? ['Older backups could not be moved to the trash this time.']
            : []),
          ...(remark.isStorageFull
            ? [
                'This browser is out of space, so no new save points were added. Your papers are all in the backup.',
              ]
            : []),
        ].join(' ')}
      </StyledCloudText>
    ) : null}
  </>
);
