import { isNonEmptyString } from '@sniptt/guards';
import { strToU8, zip } from 'fflate';

import {
  type BuildBundleInput,
  type ManuscriptBundle,
  type ManuscriptDocNode,
  slugifyTitle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { keepPreparedCitations } from '@/local-db/research/manuscript/manuscriptCslIntegration';
import { prepareManuscriptDiagramImages } from '@/local-db/research/manuscript/manuscriptDiagram';
import { checkManuscriptFigures } from '@/local-db/research/manuscript/manuscriptFigureCheck';
import {
  inlineMarkupToPlainText,
  markInlineText,
} from '@/local-db/research/manuscript/manuscriptInlineMath';
import {
  type SubmissionCheck,
  type SubmissionMaterials,
  type SubmissionReadiness,
} from '@/local-db/research/manuscript/manuscriptSubmission';
import { resolvePaperText } from '@/local-db/research/paper-text/resolvePaperText';

import { submissionAuthors } from './contributorDetails';
import {
  type JournalPackageDefinition,
  type PackageFileKind,
  type PackageStage,
} from './journalPackageDefinition';
import { keyFigurePng } from './keyFigure';
import {
  checkJournalPackage,
  printPackageManuscript,
  toReadiness,
} from './packageChecks';
import { type PackageManuscript, packageAnswers } from './packageDetails';
import {
  createPackageFigureFiles,
  dataUrlBytes,
  MEGABYTE,
  type PackageFigureFile,
  packageFigures,
} from './packageFigures';
import { buildSubmissionBundles } from './submissionBundles';

export type PackageFile = {
  name: string;
  kind: PackageFileKind | 'CHECKLIST';
  bytes: Uint8Array;
};

export type JournalPackage = {
  readiness: SubmissionReadiness;
  // Empty while something still blocks it.
  files: PackageFile[];
  filename: string;
  blob: Blob | null;
};

export type JournalPackageInput = {
  input: BuildBundleInput;
  manuscript: PackageManuscript;
  materials: SubmissionMaterials;
  definition: JournalPackageDefinition;
  stage: PackageStage;
};

const blobBytes = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await new Response(blob).arrayBuffer());

const zipFiles = async (
  files: Record<string, Uint8Array>,
  level: 0 | 6 = 6,
): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    zip(files, { level }, (error, data) =>
      error === null ? resolve(data) : reject(error),
    );
  });

// The text, then the tables, then the figure captions: “the actual text
// followed by the table(s) and figure caption(s) … as one file”.
export const withFiguresAtEnd = (
  bundle: ManuscriptBundle,
): ManuscriptBundle => {
  const isMoved = (node: ManuscriptDocNode) =>
    node.kind === 'table' || node.kind === 'figure';
  const caption = (figure: ManuscriptBundle['numberedFigures'][number]) => ({
    ...figure,
    diagramSource: null,
    imageSource: null,
    imageSvg: null,
    imageUrl: null,
  });
  return keepPreparedCitations(
    {
      ...bundle,
      numberedFigures: bundle.numberedFigures.map(caption),
      nodes: [
        ...bundle.nodes.filter((node) => !isMoved(node)),
        ...bundle.numberedFigures.flatMap((figure): ManuscriptDocNode[] =>
          bundle.nodes.filter(
            (node) => node.kind === 'table' && node.figure.id === figure.id,
          ),
        ),
        ...bundle.numberedFigures.flatMap((figure): ManuscriptDocNode[] =>
          bundle.nodes.flatMap((node): ManuscriptDocNode[] =>
            node.kind === 'figure' && node.figure.id === figure.id
              ? [{ kind: 'figure', figure: caption(node.figure) }]
              : [],
          ),
        ),
      ],
    },
    bundle,
  );
};

// “All pages must be numbered consecutively and line numbers must be
// included”, whatever the paper's own settings say.
const withReviewNumbers = (bundle: ManuscriptBundle): ManuscriptBundle =>
  keepPreparedCitations(
    {
      ...bundle,
      style: { ...bundle.style, lineNumbering: true, pageNumbering: true },
    },
    bundle,
  );

const sizeCheck = (
  id: string,
  label: string,
  bytes: number,
  limitMegabytes: number | undefined,
  target: SubmissionCheck['target'],
): SubmissionCheck[] =>
  limitMegabytes !== undefined && bytes > limitMegabytes * MEGABYTE
    ? [
        {
          id: `size-${id}`,
          label,
          detail: `${(bytes / MEGABYTE).toFixed(1)} MB. The journal takes up to ${limitMegabytes} MB.`,
          severity: 'ERROR',
          target,
        },
      ]
    : [];

// The limits hold for the files as they are, so they are known only once the
// files are made.
export const checkPackageSizes = (
  files: PackageFile[],
  figures: Pick<PackageFigureFile, 'figure' | 'name' | 'bytes'>[],
  { limits }: Pick<JournalPackageDefinition, 'limits'>,
  isFinal: boolean,
): SubmissionCheck[] => {
  const sizeOf = (kind: PackageFile['kind']) =>
    files
      .filter((file) => file.kind === kind)
      .reduce((total, { bytes }) => total + bytes.length, 0);
  const uploaded = files
    .filter(({ kind }) => kind !== 'SUPPLEMENT_PDF' && kind !== 'CHECKLIST')
    .reduce((total, { bytes }) => total + bytes.length, 0);
  return [
    ...sizeCheck(
      'manuscript',
      'Paper as PDF',
      sizeOf('MANUSCRIPT_PDF'),
      limits.manuscriptMegabytes,
      'figures',
    ),
    ...sizeCheck(
      'supplement',
      'Supplement',
      sizeOf('SUPPLEMENT_PDF'),
      limits.supplementMegabytes,
      'figures',
    ),
    ...figures.flatMap(({ figure, name, bytes }) =>
      sizeCheck(
        name,
        `${figure.label} (${name})`,
        bytes.length,
        name.endsWith('.pdf')
          ? limits.figurePdfMegabytes
          : limits.figureBitmapMegabytes,
        'figures',
      ),
    ),
    ...(isFinal
      ? sizeCheck(
          'total',
          'All files together, without the supplement',
          uploaded,
          limits.totalMegabytes,
          'figures',
        )
      : []),
  ];
};

const checklistText = (
  bundle: ManuscriptBundle,
  { manuscript, definition, stage }: JournalPackageInput,
  readiness: SubmissionReadiness,
  files: PackageFile[],
  figures: PackageFigureFile[],
): string => {
  const authors = submissionAuthors(manuscript);
  const { aiUse } = packageAnswers(manuscript, bundle.style);
  const open = readiness.checks.filter(({ severity }) => severity !== 'READY');
  return [
    `${bundle.metadata.title}`,
    `${bundle.metadata.journal || bundle.style.name || ''}, ${stage.label.toLowerCase()}`,
    '',
    'This list is for you. Do not upload it.',
    '',
    'FILES',
    ...files.map(
      ({ name, bytes }) => `  ${name} (${Math.ceil(bytes.length / 1000)} kB)`,
    ),
    ...figures.map(
      ({ figure, name, note }) =>
        `    ${name}: ${figure.label}${note === undefined ? '' : `. ${note}`}`,
    ),
    ...(stage.alsoNeeds ?? []).map(
      (need) => `  Not in this package, from the Revisions tab: ${need}`,
    ),
    '',
    'AUTHORS, FOR THE REGISTRATION FORM',
    ...authors.map(({ name, orcid, email, affiliations, isCorresponding }) =>
      [
        `  ${name}${isCorresponding ? ' (corresponding author)' : ''}`,
        orcid === undefined ? 'no ORCID iD' : `ORCID ${orcid}`,
        email,
        affiliations.join(' and '),
      ]
        .filter(isNonEmptyString)
        .join('; '),
    ),
    '',
    'WRITTEN BY THE JOURNAL, NOT BY YOU',
    ...definition.statements
      .filter(({ need }) => need === 'JOURNAL')
      .map(({ heading }) => `  ${heading}`),
    ...(definition.aiPolicy === undefined
      ? []
      : [
          '',
          'USE OF AI TOOLS',
          `  ${definition.aiPolicy.reminder}`,
          `  Your answer: ${
            aiUse === 'DECLARED'
              ? 'declared in the paper'
              : aiUse === 'LANGUAGE'
                ? 'only for grammar and readability'
                : aiUse === 'NONE'
                  ? 'not used'
                  : 'not given'
          }`,
          `  ${definition.aiPolicy.url}`,
        ]),
    '',
    open.length === 0 ? 'NOTHING LEFT TO LOOK AT' : 'STILL TO LOOK AT',
    ...open.map(({ label, detail }) => `  ${label}: ${detail}`),
    ...(definition.rulesUrl === undefined
      ? []
      : ['', `The journal’s rules: ${definition.rulesUrl}`]),
    '',
  ].join('\n');
};

export const createJournalPackage = async (
  packageInput: JournalPackageInput,
): Promise<JournalPackage> => {
  const { input, manuscript, materials, definition, stage } = packageInput;
  const bundles = await buildSubmissionBundles(
    input,
    definition,
    manuscript.competingInterests,
  );
  const whole = await prepareManuscriptDiagramImages(bundles.whole);
  const readiness = checkJournalPackage({
    bundle: whole,
    sections: resolvePaperText(input).sections,
    manuscript,
    materials,
    definition,
    stage,
    figureChecks: await checkManuscriptFigures(
      bundles.whole.numberedFigures,
      bundles.whole.style,
    ),
  });
  const base = slugifyTitle(bundles.whole.metadata.title);
  const filename = `${base}-${stage.id.toLowerCase().replaceAll('_', '-')}.zip`;
  const blocked = (result: SubmissionReadiness): JournalPackage => ({
    readiness: result,
    files: [],
    filename,
    blob: null,
  });
  if (!readiness.ready) return blocked(readiness);

  const answers = packageAnswers(
    printPackageManuscript(manuscript, whole),
    whole.style,
  );
  const files: PackageFile[] = [];
  const failures: SubmissionCheck[] = [];
  let figureFiles: PackageFigureFile[] = [];
  const add = (
    kind: PackageFile['kind'],
    name: string,
    bytes: Uint8Array | null,
  ) => {
    if (bytes !== null && bytes.length > 0) files.push({ kind, name, bytes });
  };
  // One after another: the Word and PDF exporters both borrow globals.
  for (const kind of stage.files) {
    switch (kind) {
      case 'MANUSCRIPT_PDF': {
        const { exportManuscriptToPdfBlob } = await import(
          '@/local-db/research/manuscript/manuscriptPdfExport'
        );
        add(
          kind,
          `${base}-manuscript.pdf`,
          await blobBytes(
            await exportManuscriptToPdfBlob(withReviewNumbers(bundles.main)),
          ),
        );
        break;
      }
      case 'MANUSCRIPT_DOCX': {
        const { exportManuscriptToDocxBlob } = await import(
          '@/local-db/research/manuscript/manuscriptDocxExport'
        );
        add(
          kind,
          `${base}-manuscript.docx`,
          await blobBytes(
            await exportManuscriptToDocxBlob(
              definition.wordFile.figuresAtEnd === 'CAPTIONS'
                ? withFiguresAtEnd(bundles.main)
                : bundles.main,
            ),
          ),
        );
        break;
      }
      case 'SUPPLEMENT_PDF': {
        if (bundles.supplement === null) break;
        const { exportManuscriptToPdfBlob } = await import(
          '@/local-db/research/manuscript/manuscriptPdfExport'
        );
        add(
          kind,
          `${base}-supplement.pdf`,
          await blobBytes(await exportManuscriptToPdfBlob(bundles.supplement)),
        );
        break;
      }
      case 'FIGURES_ZIP': {
        const made = await createPackageFigureFiles(
          await prepareManuscriptDiagramImages(bundles.main),
          definition,
        );
        figureFiles = made.files;
        failures.push(
          ...made.failed.map(
            ({ figure, reason }): SubmissionCheck => ({
              id: `figure-file-${figure.id}`,
              label: figure.label,
              detail: reason,
              severity: 'ERROR',
              target: 'figures',
            }),
          ),
        );
        if (figureFiles.length > 0) {
          add(
            kind,
            'figures.zip',
            await zipFiles(
              Object.fromEntries(
                figureFiles.map(({ name, bytes }) => [name, bytes]),
              ),
            ),
          );
        }
        break;
      }
      case 'KEY_FIGURE': {
        const chosen = answers.keyFigure.startsWith('data:image/')
          ? answers.keyFigure
          : packageFigures(whole).find(
              ({ id, refKey }) =>
                id === answers.keyFigure || refKey === answers.keyFigure,
            )?.imageUrl;
        const picture = isNonEmptyString(chosen)
          ? await keyFigurePng(chosen)
          : null;
        add(
          kind,
          'key-figure.png',
          picture === null ? null : (dataUrlBytes(picture)?.bytes ?? null),
        );
        if (picture === null) {
          failures.push({
            id: 'key-figure-file',
            label: 'Key figure',
            detail: 'The picture cannot be read. Choose another one.',
            severity: 'ERROR',
            target: 'submission',
          });
        }
        break;
      }
      case 'ABSTRACT_TEXT':
        add(kind, 'abstract.txt', strToU8(plainAbstract(whole)));
        break;
      case 'SHORT_SUMMARY_TEXT':
        add(kind, 'short-summary.txt', strToU8(answers.shortSummary));
        break;
    }
  }

  const complete = toReadiness([
    ...readiness.checks,
    ...failures,
    ...checkPackageSizes(
      files,
      figureFiles,
      definition,
      stage.files.includes('FIGURES_ZIP'),
    ),
  ]);
  if (!complete.ready) return blocked(complete);
  files.push({
    kind: 'CHECKLIST',
    name: 'checklist-for-you.txt',
    bytes: strToU8(
      checklistText(whole, packageInput, complete, files, figureFiles),
    ),
  });
  const zipped = await zipFiles(
    Object.fromEntries(files.map(({ name, bytes }) => [name, bytes])),
  );
  return {
    readiness: complete,
    files,
    filename,
    blob: new Blob([new Uint8Array(zipped).buffer], {
      type: 'application/zip',
    }),
  };
};

// For the form on the journal's site, which takes plain text.
const plainAbstract = (bundle: ManuscriptBundle): string => {
  const start = bundle.nodes.findIndex(
    (node) => node.kind === 'heading' && /^abstract$/i.test(node.text.trim()),
  );
  const paragraphs: string[] = [];
  for (const node of bundle.nodes.slice(start + 1)) {
    if (start === -1 || node.kind !== 'prose') break;
    paragraphs.push(node.markdown);
  }
  return inlineMarkupToPlainText(markInlineText(paragraphs.join('\n\n')))
    .replace(/\*\*|__|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, '')
    .replace(/\\([^A-Za-z\s])/g, '$1')
    .trim();
};
