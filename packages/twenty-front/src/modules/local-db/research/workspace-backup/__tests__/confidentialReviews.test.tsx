import { render, screen } from '@testing-library/react';

import { GoogleDriveCard } from '@/local-db/research/workspace-backup/components/GoogleDriveCard';
import { WorkspaceExportCard } from '@/local-db/research/workspace-backup/components/WorkspaceExportCard';

jest.mock(
  '@/local-db/research/workspace-backup/utils/googleDriveBackup',
  () => ({ isCloudBackupAvailable: () => false }),
);
jest.mock(
  '@/local-db/research/workspace-backup/components/GoogleDriveSetup',
  () => ({ GoogleDriveSetup: () => null }),
);

// Reviews stay out of every file made to be shared, so the two that always
// hold them have to say so.
it('says that a workspace backup holds confidential reviews', () => {
  render(
    <WorkspaceExportCard
      status={null}
      isBusy={false}
      workspaceExport={{
        activeExport: null,
        folderHandle: null,
        exportToFile: jest.fn(),
        saveToFolder: jest.fn(),
        saveToAnotherFolder: jest.fn(),
      }}
    />,
  );
  expect(screen.getByText(/what reviewers wrote/)).toHaveTextContent(
    /confidential/,
  );
});

it('says so where it is saved to Google Drive', () => {
  render(
    <GoogleDriveCard isBusy={false} onOpen={jest.fn()} onSaved={jest.fn()} />,
  );
  expect(screen.getByText(/what reviewers wrote/)).toHaveTextContent(
    /confidential/,
  );
});
