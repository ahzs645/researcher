import { isNonEmptyString } from '@sniptt/guards';
import { strToU8, zip } from 'fflate';

import { createReferencePrinter } from './printPaperReferences';
import { type ManuscriptBundle, slugifyTitle } from './manuscriptAssembly';
import { prepareManuscriptBundleWithCsl } from './manuscriptCslIntegration';
import { type ManuscriptCitationProvenance } from './manuscriptCitationProvenance';
import {
  exportManuscriptToDocxBlob,
  exportStandaloneMarkdownToDocxBlob,
} from './manuscriptDocxExport';
import {
  isHttpUrl,
  isImageDataUrl,
  resolveFigureImage,
} from './manuscriptImages';
import {
  isGraphKitSource,
  prepareManuscriptDiagramImages,
} from './manuscriptDiagram';
import { printSubmissionMaterials } from '@/local-db/research/paper-text/printSubmissionMaterials';
import { checkManuscriptFigures } from './manuscriptFigureCheck';
import { addChartPrintFiles } from './manuscriptChartFiles';
import { buildJatsArticle } from './manuscriptJatsExport';
import { type PortableManuscriptSource } from './manuscriptPortableManifest';
import { manuscriptFigureFilePath } from './manuscriptFigureFiles';
import { addPortableResearchPaperFiles } from './manuscriptPortableZip';
import {
  buildSubmissionManifest,
  type SubmissionMaterials,
  type SubmissionReadiness,
  validateSubmission,
} from './manuscriptSubmission';
import {
  CANONICAL_REQUIREMENT_FIELDS,
  parseManuscriptSubmissionExtras,
  submissionJournalKey,
} from './manuscriptSubmissionRequirements';

type Zippable = Record<string, Uint8Array>;

export type SubmissionPackage = {
  citationProvenance: ManuscriptCitationProvenance;
  filename: string;
  blob: Blob;
  readiness: SubmissionReadiness;
  includedFiles: string[];
};

export type PortableResearchPackage = {
  citationProvenance: ManuscriptCitationProvenance;
  filename: string;
  blob: Blob;
  includedFiles: string[];
};

const blobToBytes = async (blob: Blob): Promise<Uint8Array> => {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });
};

const dataUrlToBytes = (
  dataUrl: string,
): { bytes: Uint8Array; mimeType: string } | null => {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (match === null) return null;
  const binary = atob(match[2]);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return { bytes, mimeType: match[1] };
};

const addText = (files: Zippable, filename: string, content: string) => {
  if (content.trim().length > 0) files[filename] = strToU8(content);
};

const addDocx = async (
  files: Zippable,
  filename: string,
  title: string,
  markdown: string | null | undefined,
) => {
  if (
    markdown === null ||
    markdown === undefined ||
    markdown.trim().length === 0
  ) {
    return;
  }
  files[filename] = await blobToBytes(
    await exportStandaloneMarkdownToDocxBlob(title, markdown),
  );
};

const zipFiles = async (files: Zippable): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    zip(files, { level: 6 }, (error, data) => {
      if (error !== null) {
        reject(error);
        return;
      }
      resolve(data);
    });
  });

// A MECA-aligned manifest (NISO RP-30-2023 structure): one typed <item> per
// package file so publisher/preprint systems can walk the package
// programmatically instead of guessing from filenames. The JATS article is
// the machine-readable manuscript instance next to the human-editable DOCX.
const MECA_TYPE_BY_FILENAME = (filename: string, base: string): string => {
  if (filename === `${base}-manuscript.docx`) return 'manuscript';
  if (filename === `${base}.jats.xml`) return 'manuscript';
  if (filename.startsWith('figures/')) return 'figure';
  if (filename.startsWith('portable-assets/')) return 'figure';
  if (filename === 'cover-letter.docx') return 'cover-letter';
  if (filename === 'metadata.json') return 'metadata';
  if (filename === 'references.json') return 'metadata';
  if (filename === 'research-paper.json') return 'metadata';
  if (filename === 'submission-readiness.txt') return 'metadata';
  return 'supporting-information';
};

const MEDIA_TYPE_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xml: 'application/xml',
  json: 'application/json',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

const escapeManifestXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const buildMecaManifest = (
  filenames: string[],
  base: string,
  bundle: ManuscriptBundle,
): string => {
  const items = filenames.map((filename, index) => {
    const extension = filename
      .slice(filename.lastIndexOf('.') + 1)
      .toLowerCase();
    const mediaType =
      MEDIA_TYPE_BY_EXTENSION[extension] ?? 'application/octet-stream';
    const type = MECA_TYPE_BY_FILENAME(filename, base);
    return [
      `  <item id="item-${index + 1}" type="${type}">`,
      `   <instance href="${escapeManifestXml(filename)}" media-type="${mediaType}"/>`,
      '  </item>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- MECA-aligned package manifest (NISO RP-30-2023 structure) -->',
    `<manifest xmlns:xlink="http://www.w3.org/1999/xlink" version="MECA 1.0">`,
    ` <title>${escapeManifestXml(bundle.metadata.title)}</title>`,
    ...items,
    '</manifest>',
    '',
  ].join('\n');
};

export const createPortableResearchPackage = async (
  bundle: ManuscriptBundle,
  materials: SubmissionMaterials,
  portableSource: PortableManuscriptSource,
  // Adds what belongs next to the paper, such as its history.
  addFiles?: (files: Record<string, Uint8Array>) => Promise<void>,
): Promise<PortableResearchPackage> => {
  const files: Record<string, Uint8Array> = {};
  bundle = await prepareManuscriptBundleWithCsl(bundle);
  addPortableResearchPaperFiles(
    files,
    portableSource,
    bundle.style,
    materials,
    bundle.citationProvenance,
  );
  await addFiles?.(files);
  const zipped = await zipFiles(files);
  return {
    citationProvenance: bundle.citationProvenance,
    filename: `${slugifyTitle(bundle.metadata.title)}-portable-research.zip`,
    blob: new Blob([new Uint8Array(zipped).buffer], {
      type: 'application/zip',
    }),
    includedFiles: Object.keys(files).sort(),
  };
};

export type ManuscriptSubmissionFigures = {
  // Figures with pixels, as files to put in the ZIP.
  files: Record<string, Uint8Array>;
  // Figures that ship as a reference rather than a file, one line each.
  linked: string[];
};

// Split the manuscript's figures into files and references. Pure, so what
// happens to each kind of figure is testable without building a ZIP.
export const manuscriptSubmissionFigures = (
  bundle: ManuscriptBundle,
): ManuscriptSubmissionFigures => {
  const result: ManuscriptSubmissionFigures = { files: {}, linked: [] };
  for (const figure of bundle.numberedFigures) {
    if (figure.assetKind === 'TABLE') continue;
    if (isImageDataUrl(figure.imageUrl)) {
      const decoded = dataUrlToBytes(figure.imageUrl as string);
      if (decoded !== null) {
        result.files[manuscriptFigureFilePath(figure, decoded.mimeType)] =
          decoded.bytes;
      }
      continue;
    }
    if (isHttpUrl(figure.imageUrl)) {
      result.linked.push(`${figure.label}: ${figure.imageUrl}`);
      continue;
    }
    const image = resolveFigureImage(figure);
    if (image.kind === 'url') {
      result.linked.push(`${figure.label}: ${image.src}`);
    } else if (isNonEmptyString(figure.diagramSource)) {
      // The diagram did not render to an image, so say so here instead of
      // letting the figure disappear from the package without a trace.
      result.linked.push(
        `${figure.label}: ${isGraphKitSource(figure.diagramSource) ? 'GraphKit chart' : 'Mermaid diagram'}, not rendered — source in the portable package`,
      );
    }
  }
  return result;
};

const addFigures = async (files: Zippable, bundle: ManuscriptBundle) => {
  const { files: figureFiles, linked } = manuscriptSubmissionFigures(bundle);
  for (const [path, bytes] of Object.entries(figureFiles)) {
    files[path] = bytes;
  }
  linked.push(...(await addChartPrintFiles(files, bundle)));
  addText(files, 'figures/linked-figures.txt', linked.join('\n'));
};

const addSubmissionExtras = (
  files: Zippable,
  bundle: ManuscriptBundle,
  materials: SubmissionMaterials,
): string[] => {
  const template = {
    id:
      bundle.style.id?.trim() ||
      bundle.style.profileKey?.trim() ||
      bundle.metadata.journal ||
      'journal',
    profileKey: bundle.style.profileKey,
  };
  const values =
    parseManuscriptSubmissionExtras(materials.submissionExtras)[
      submissionJournalKey(template)
    ] ?? {};
  const filenames: string[] = [];

  for (const [key, value] of Object.entries(values)) {
    if (
      CANONICAL_REQUIREMENT_FIELDS[key] !== undefined ||
      value.trim().length === 0
    ) {
      continue;
    }
    const safeKey = key.replace(/[^A-Za-z0-9_-]+/g, '-');
    const filename = `submission-extras/${safeKey}.txt`;
    addText(files, filename, value);
    filenames.push(filename);
  }

  return filenames.sort();
};

export const createSubmissionPackage = async (
  bundle: ManuscriptBundle,
  materials: SubmissionMaterials,
  portableSource?: PortableManuscriptSource,
): Promise<SubmissionPackage> => {
  bundle = await prepareManuscriptBundleWithCsl(bundle);
  const readiness = validateSubmission(
    bundle,
    materials,
    await checkManuscriptFigures(bundle.numberedFigures, bundle.style),
  );
  // Guard the API as well as the button, before rendering or writing any files.
  if (!readiness.ready) {
    const failures = readiness.checks
      .filter((check) => check.severity === 'ERROR')
      .map((check) => `${check.label}: ${check.detail}`);
    throw new Error(`Submission package blocked. ${failures.join(' ')}`);
  }
  const { materials: printedMaterials } = printSubmissionMaterials(
    materials,
    bundle.sourceInput.manuscript,
    bundle.paperText,
    bundle.style,
    createReferencePrinter(bundle),
  );
  const files: Zippable = {};
  const base = slugifyTitle(bundle.metadata.title);
  files[`${base}-manuscript.docx`] = await blobToBytes(
    await exportManuscriptToDocxBlob(bundle),
  );
  // JATS and separate figure files need rasterized diagrams too; citation
  // formatting is already complete and must not be attempted again.
  bundle = await prepareManuscriptDiagramImages(bundle);
  // The machine-readable article instance: publisher systems ingest JATS,
  // humans edit the DOCX. Both are the same manuscript.
  files[`${base}.jats.xml`] = strToU8(buildJatsArticle(bundle));
  addText(files, 'references.json', JSON.stringify(bundle.cslJson, null, 2));
  const submissionExtraFiles = addSubmissionExtras(
    files,
    bundle,
    printedMaterials,
  );
  addText(
    files,
    'submission-readiness.txt',
    buildSubmissionManifest(bundle, readiness, submissionExtraFiles),
  );
  addText(
    files,
    'metadata.json',
    JSON.stringify(
      {
        title: bundle.metadata.title,
        authors: bundle.metadata.authors,
        affiliations: bundle.metadata.affiliations,
        correspondingAuthor: bundle.metadata.correspondingAuthor,
        journal: bundle.metadata.journal,
        profileKey: bundle.style.profileKey,
        keywords: bundle.metadata.keywords,
        citationStyleId: bundle.metadata.citationStyleId,
        citationProvenance: bundle.citationProvenance,
      },
      null,
      2,
    ),
  );

  // BlockNote's DOCX exporter temporarily installs browser-compatible globals.
  // Keep companion exports sequential so concurrent documents cannot restore
  // those globals while another export is still using them.
  await addDocx(
    files,
    'cover-letter.docx',
    'Cover letter',
    printedMaterials.coverLetter,
  );
  await addDocx(
    files,
    'highlights.docx',
    'Highlights',
    printedMaterials.highlights,
  );
  await addDocx(
    files,
    'competing-interests.docx',
    'Declaration of competing interests',
    printedMaterials.competingInterests,
  );
  await addDocx(
    files,
    'suggested-reviewers.docx',
    'Suggested reviewers',
    printedMaterials.suggestedReviewers,
  );
  await addFigures(files, bundle);
  // The portable copy holds the paper as stored. A journal must not find the
  // passages in it that were set aside.
  if (
    portableSource !== undefined &&
    bundle.paperText.switchedOffGroups.length === 0
  ) {
    addPortableResearchPaperFiles(
      files,
      portableSource,
      bundle.style,
      materials,
      bundle.citationProvenance,
    );
  }
  files['manifest.xml'] = strToU8(
    buildMecaManifest(Object.keys(files).sort(), base, bundle),
  );

  const zipped = await zipFiles(files);
  return {
    citationProvenance: bundle.citationProvenance,
    filename: `${base}-${slugifyTitle(bundle.metadata.journal || 'submission')}.zip`,
    blob: new Blob([new Uint8Array(zipped).buffer], {
      type: 'application/zip',
    }),
    readiness,
    includedFiles: Object.keys(files).sort(),
  };
};
