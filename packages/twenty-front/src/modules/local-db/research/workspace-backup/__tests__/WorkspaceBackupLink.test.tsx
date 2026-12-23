import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { type CloudBackupSnapshot } from '@/local-db/research/workspace-archive/cloud/cloudBackup';
import { createCloudBackupState } from '@/local-db/research/workspace-archive/cloud/cloudBackupState';
import { WorkspaceBackupLink } from '@/local-db/research/workspace-backup/components/WorkspaceBackupLink';

const connect = jest.fn();
let snapshot: CloudBackupSnapshot;

jest.mock(
  '@/local-db/research/workspace-backup/hooks/useGoogleDriveBackup',
  () => ({
    useGoogleDriveBackup: () => ({ cloudBackup: { connect }, snapshot }),
  }),
);
jest.mock(
  '@/local-db/research/workspace-backup/hooks/useWorkspaceBackupStatus',
  () => ({
    isWorkspaceBackupAvailable: () => true,
    useWorkspaceBackupStatus: () => ({
      status: null,
      needsBackup: true,
      refresh: jest.fn(),
    }),
  }),
);

const show = (changes: Partial<CloudBackupSnapshot>, isAutoSaveOn = true) => {
  snapshot = {
    settings: {
      ...createCloudBackupState(),
      autoSave: { isOn: isAutoSaveOn, everyMinutes: 30 },
    },
    isConnected: false,
    activity: null,
    error: null,
    stoppedUpload: null,
    unseen: [],
    files: null,
    remark: null,
    ...changes,
  };
  render(
    <MemoryRouter>
      <WorkspaceBackupLink />
    </MemoryRouter>,
  );
};

describe('WorkspaceBackupLink', () => {
  beforeEach(() => connect.mockClear());

  it.each([null, { code: 'SIGN_IN_NEEDED' as const }])(
    'asks with a button when the permission ran out, and opens nothing itself',
    (error) => {
      show({ error });
      expect(connect).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText('Continue saving to Google Drive'));
      expect(connect).toHaveBeenCalledWith({ savesNext: true });
    },
  );

  it('says that nothing reached Drive when there is a problem', () => {
    show({ isConnected: true, error: { code: 'CLOUD_FULL' } });
    expect(screen.getByText('Not saved to Google Drive')).toBeTruthy();
  });

  it('is the plain link while saving by itself is off', () => {
    show({}, false);
    expect(screen.getByText('Not backed up yet')).toBeTruthy();
  });
});
