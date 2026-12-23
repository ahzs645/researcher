import { useEffect } from 'react';
import { Button } from 'twenty-ui/input';

import {
  StyledExportCard,
  StyledExportCardDescription,
  StyledExportCardHeader,
  StyledExportCardTitle,
} from '@/local-db/research/components/composer/export/ManuscriptExportCard';
import { type CloudBackupFile } from '@/local-db/research/workspace-archive/cloud/cloudBackupService';
import { CloudBackupList } from '@/local-db/research/workspace-backup/components/CloudBackupList';
import { CloudBackupNotices } from '@/local-db/research/workspace-backup/components/CloudBackupNotices';
import { CloudBackupOptions } from '@/local-db/research/workspace-backup/components/CloudBackupOptions';
import {
  StyledCloudActions,
  StyledCloudNote,
  StyledCloudSection,
  StyledCloudText,
} from '@/local-db/research/workspace-backup/components/CloudBackupStyles';
import { GoogleDriveSetup } from '@/local-db/research/workspace-backup/components/GoogleDriveSetup';
import { useGoogleDriveBackup } from '@/local-db/research/workspace-backup/hooks/useGoogleDriveBackup';
import { GOOGLE_PERMISSIONS_URL } from '@/local-db/research/workspace-backup/utils/describeCloudBackup';
import { formatBackupTime } from '@/local-db/research/workspace-backup/utils/describeImport';
import { isCloudBackupAvailable } from '@/local-db/research/workspace-backup/utils/googleDriveBackup';
import { useSnackBar } from '@/ui/feedback/snack-bar-manager/hooks/useSnackBar';

type GoogleDriveContentProps = {
  isBusy: boolean;
  onOpen: (file: CloudBackupFile) => void;
  onSaved: () => Promise<void>;
};

type GoogleDriveCardProps = GoogleDriveContentProps;

const GoogleDriveContent = ({
  isBusy: isPageBusy,
  onOpen,
  onSaved,
}: GoogleDriveContentProps) => {
  const { cloudBackup, snapshot } = useGoogleDriveBackup();
  const { enqueueInfoSnackBar, enqueueSuccessSnackBar } = useSnackBar();
  const { activity, files, isConnected, settings, stoppedUpload } = snapshot;
  const isBusy = isPageBusy || activity !== null;
  const lastSave = settings?.lastSave;

  useEffect(() => {
    void cloudBackup.load();
  }, [cloudBackup]);

  // An automatic save counts for the page's own “Last backup” as well.
  useEffect(() => {
    if (lastSave !== undefined) void onSaved();
  }, [lastSave, onSaved]);

  if (settings === null) return null;
  if (cloudBackup.getClientId() === undefined) {
    return (
      <GoogleDriveSetup
        onUseClientId={(clientId) => void cloudBackup.setClientId(clientId)}
      />
    );
  }

  const { account } = settings;
  const accountName = account?.email ?? account?.name ?? 'your account';

  const disconnect = async () => {
    if (await cloudBackup.disconnect()) {
      enqueueSuccessSnackBar({
        message:
          'Disconnected. This site can no longer use your Google Drive. Your backups stay there.',
      });
    } else {
      enqueueInfoSnackBar({
        message:
          'Disconnected in this browser. Google may still list the permission. You can remove it in your Google account.',
      });
    }
  };

  return (
    <>
      {account !== undefined ? (
        <StyledCloudText>
          {isConnected ? 'Connected as ' : 'Not connected at the moment: '}
          {account.name !== undefined && account.email !== undefined
            ? `${account.name} (${account.email})`
            : accountName}
          {lastSave !== undefined
            ? `. Last saved there: ${formatBackupTime(lastSave.at)}.`
            : '. Nothing saved there from this browser yet.'}
        </StyledCloudText>
      ) : null}
      {account !== undefined && !isConnected && activity === null ? (
        <StyledCloudNote>
          Google’s permission lasts about an hour and ends when the page
          reloads. Press the button to go on.
        </StyledCloudNote>
      ) : null}

      <StyledCloudActions>
        {isConnected ? (
          <Button
            title="Save to Google Drive now"
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isBusy || stoppedUpload !== null}
            onClick={() => void cloudBackup.save()}
          />
        ) : (
          <Button
            title={
              account === undefined
                ? 'Connect Google Drive…'
                : `Continue as ${accountName}`
            }
            variant="primary"
            accent="blue"
            size="medium"
            disabled={isBusy}
            onClick={() => void cloudBackup.connect()}
          />
        )}
        {account !== undefined ? (
          <>
            <Button
              title="Another account…"
              variant="tertiary"
              size="medium"
              disabled={isBusy}
              onClick={() => void cloudBackup.connect({ isOtherAccount: true })}
            />
            <Button
              title="Disconnect"
              variant="tertiary"
              size="medium"
              disabled={isBusy}
              onClick={() => void disconnect()}
            />
          </>
        ) : null}
        {settings.clientId !== undefined && account === undefined ? (
          <Button
            title="Change client ID"
            variant="tertiary"
            size="medium"
            disabled={isBusy}
            onClick={() => void cloudBackup.setClientId(undefined)}
          />
        ) : null}
      </StyledCloudActions>

      <CloudBackupNotices
        cloudBackup={cloudBackup}
        snapshot={snapshot}
        isBusy={isBusy}
        onOpen={onOpen}
      />

      {account !== undefined ? (
        <>
          <CloudBackupOptions cloudBackup={cloudBackup} settings={settings} />
          {isConnected && files !== null ? (
            <CloudBackupList
              files={files}
              ownBrowserId={settings.browserId}
              isBusy={isBusy}
              onOpen={onOpen}
            />
          ) : null}
        </>
      ) : null}

      <StyledCloudSection>
        <StyledCloudNote>
          Google’s script is loaded when you connect, not before. You can
          withdraw the permission at any time on{' '}
          <a
            href={GOOGLE_PERMISSIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            your Google account’s page
          </a>
          .
        </StyledCloudNote>
      </StyledCloudSection>
    </>
  );
};

export const GoogleDriveCard = ({
  isBusy,
  onOpen,
  onSaved,
}: GoogleDriveCardProps) => (
  <StyledExportCard aria-labelledby="google-drive-title">
    <StyledExportCardHeader>
      <StyledExportCardTitle id="google-drive-title">
        Save to Google Drive
      </StyledExportCardTitle>
      <StyledExportCardDescription>
        Puts the same ZIP as “Export workspace” into the folder “Researcher
        backups” in your own Google Drive, a new file each time. It holds your
        unpublished papers, comments, and what reviewers wrote with your
        replies, which is confidential. Whoever you share that folder with can
        read it. This site can only see the files it made there.
      </StyledExportCardDescription>
    </StyledExportCardHeader>
    {!isCloudBackupAvailable() ? (
      <StyledCloudText>
        The demo is not saved to Google Drive. Open your own workspace to use
        this.
      </StyledCloudText>
    ) : window.isSecureContext ? (
      <GoogleDriveContent isBusy={isBusy} onOpen={onOpen} onSaved={onSaved} />
    ) : (
      <StyledCloudSection>
        <StyledCloudText>
          Google Drive works only on the secure address of this page:{' '}
          <a href={window.location.href.replace(/^http:/, 'https:')}>
            {window.location.origin.replace(/^http:/, 'https:')}
          </a>
          . The browser keeps the papers of the two addresses apart.
        </StyledCloudText>
      </StyledCloudSection>
    )}
  </StyledExportCard>
);
