import { hashBytes } from '@/local-db/research/history/researchHistoryHash';
import {
  dropChartPreviews,
  type KeptChartPicture,
} from '@/local-db/research/manuscript/manuscriptChartPreview';
import {
  parsePortableResearchPaperManifest,
  PORTABLE_MANUSCRIPT_FILENAME,
  PORTABLE_MANUSCRIPT_VERSION,
  type PortableResearchPaperManifest,
} from '@/local-db/research/manuscript/manuscriptPortableManifest';
import { bytesToDataUrl } from '@/local-db/research/manuscript/manuscriptPortableZip';

import { type IncomingHistory } from './incomingWorkspace';
import {
  PAPER_REVIEWS_FILENAME,
  type PaperReviews,
  parsePaperReviews,
} from './paperZipReviews';
import {
  HISTORY_FOLDER,
  WorkspaceArchiveError,
  type WorkspaceArchiveManifest,
} from './workspaceArchiveFormat';
import { readArchiveHistory } from './workspaceArchiveHistory';
import {
  type ArchiveFileReader,
  decodeArchiveText,
  isPlainObject,
} from './workspaceArchiveRecordFiles';
import {
  type ByteSource,
  openWorkspaceZip,
  type WorkspaceZip,
} from './workspaceZipReader';

export type PaperZip = {
  // Images are data URLs again, without the previews of charts drawn here.
  manifest: PortableResearchPaperManifest;
  keptPictures: KeptChartPicture[];
  history: IncomingHistory;
  // Null unless the author chose to send them along.
  reviews: PaperReviews | null;
};

const refuse = (message: string) =>
  new WorkspaceArchiveError(`${message} Nothing was imported.`);

const isRecordArray = (value: unknown): boolean =>
  Array.isArray(value) && value.every(isPlainObject);

const parseManifest = (text: string): PortableResearchPaperManifest => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw refuse('research-paper.json is not valid JSON.');
  }
  if (
    isPlainObject(value) &&
    typeof value.schemaVersion === 'number' &&
    value.schemaVersion > PORTABLE_MANUSCRIPT_VERSION
  ) {
    throw refuse(
      'This paper was exported by a newer version of Researcher. Reload this page to get the newest version, then import it again.',
    );
  }
  try {
    const manifest = parsePortableResearchPaperManifest(text);
    if (
      !isRecordArray(manifest.sections) ||
      !isRecordArray(manifest.figures) ||
      !isRecordArray(manifest.references)
    ) {
      throw new Error('Entries must be objects');
    }
    return manifest;
  } catch {
    throw refuse('This ZIP does not hold a paper Researcher can read.');
  }
};

const readHistory = async (zip: WorkspaceZip): Promise<IncomingHistory> => {
  // The paper's format has no list of files. Its history needs none: every
  // save point and every version carries its own fingerprint.
  const files: WorkspaceArchiveManifest['files'] = {};
  if (zip.paths.some((path) => path.startsWith(`${HISTORY_FOLDER}/`))) {
    for (const path of zip.paths) {
      const bytes = await zip.read(path);
      files[path] = { sha256: await hashBytes(bytes), bytes: bytes.length };
    }
  }
  const reader: ArchiveFileReader = {
    sha256Of: (path) => {
      if (!Object.hasOwn(files, path)) {
        throw refuse(`${path} is missing from this ZIP.`);
      }
      return files[path].sha256;
    },
    readText: async (path) => decodeArchiveText(await zip.read(path), path),
  };
  return readArchiveHistory({
    manifest: { files },
    reader,
    readFile: (path) => zip.read(path),
  });
};

export const isPaperZip = (zip: WorkspaceZip): boolean =>
  zip.paths.includes(PORTABLE_MANUSCRIPT_FILENAME);

export const readPaperZip = async (source: ByteSource): Promise<PaperZip> => {
  const zip = await openWorkspaceZip(source);
  if (!isPaperZip(zip)) {
    throw refuse('This ZIP does not hold a paper Researcher can read.');
  }
  const manifest = parseManifest(
    decodeArchiveText(
      await zip.read(PORTABLE_MANUSCRIPT_FILENAME),
      PORTABLE_MANUSCRIPT_FILENAME,
    ),
  );
  const figures: PortableResearchPaperManifest['figures'] = [];
  for (const figure of manifest.figures) {
    if (figure.imagePath === undefined) {
      figures.push(figure);
      continue;
    }
    if (zip.sizeOf(figure.imagePath) === undefined) {
      throw refuse(`${figure.imagePath} is missing from this ZIP.`);
    }
    figures.push({
      ...figure,
      imageUrl: bytesToDataUrl(
        await zip.read(figure.imagePath),
        figure.imagePath,
      ),
    });
  }
  const checked = await dropChartPreviews(figures);
  return {
    manifest: { ...manifest, figures: checked.figures },
    keptPictures: checked.keptPictures,
    history: await readHistory(zip),
    reviews: zip.paths.includes(PAPER_REVIEWS_FILENAME)
      ? parsePaperReviews(
          decodeArchiveText(
            await zip.read(PAPER_REVIEWS_FILENAME),
            PAPER_REVIEWS_FILENAME,
          ),
        )
      : null,
  };
};
