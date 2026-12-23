import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import { downloadExportFile } from '@/local-db/research/manuscript/manuscriptExport';
import { buildBridgeWorkspaceCopy } from '@/local-db/twenty-local/buildBridgeWorkspaceCopy';
import { type ResearchSeedMode } from '@/local-db/twenty-local/getResearchSeedMode';

export const downloadBridgeWorkspaceCopy = async (
  mode: ResearchSeedMode,
): Promise<string> => {
  const copy = await buildBridgeWorkspaceCopy(
    getBridgeDatabaseNames(mode).records,
  );
  const filename = `researcher-${mode === 'demo' ? 'demo' : 'workspace'}-${new Date().toISOString().slice(0, 10)}.zip`;
  downloadExportFile({
    filename,
    mimeType: 'application/zip',
    content: new Blob([new Uint8Array(copy).buffer], {
      type: 'application/zip',
    }),
  });
  return filename;
};
