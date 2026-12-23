import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { backUpStoredWorkspace } from '@/local-db/research/workspace-archive/workspaceBackup';
import { buildBridgeWorkspaceCopy } from '@/local-db/twenty-local/buildBridgeWorkspaceCopy';
import { type ResearchSeedMode } from '@/local-db/twenty-local/getResearchSeedMode';

export type WorkspaceCopy = {
  filename: string;
  // False when only the papers could be read, each as a ZIP of its own.
  isComplete: boolean;
};

const readCopy = async (
  recordsDatabaseName: string,
): Promise<{ content: Blob; isComplete: boolean }> => {
  try {
    const { zip } = await backUpStoredWorkspace(recordsDatabaseName);
    return { content: zip, isComplete: true };
  } catch {
    // A damaged workspace may still give up its papers one by one.
    const copy = await buildBridgeWorkspaceCopy(recordsDatabaseName);
    return {
      content: new Blob([new Uint8Array(copy).buffer], {
        type: 'application/zip',
      }),
      isComplete: false,
    };
  }
};

export const downloadBridgeWorkspaceCopy = async (
  mode: ResearchSeedMode,
): Promise<WorkspaceCopy> => {
  const { content, isComplete } = await readCopy(
    getBridgeDatabaseNames(mode).records,
  );
  const name = isComplete
    ? `researcher-${mode === 'demo' ? 'demo' : 'workspace'}`
    : 'researcher-papers';
  const filename = `${name}-${new Date().toISOString().slice(0, 10)}.zip`;
  downloadExportFile({ filename, mimeType: 'application/zip', content });
  return { filename, isComplete };
};

export const describeWorkspaceCopy = ({
  filename,
  isComplete,
}: WorkspaceCopy): string =>
  isComplete
    ? `Downloading ${filename}. It holds everything, save points included. Check that it arrived, and import it again under Workspace backup.`
    : `Downloading ${filename}, with one ZIP for each paper. A complete export did not work, so save points are not in it. Open it and check what it holds.`;
