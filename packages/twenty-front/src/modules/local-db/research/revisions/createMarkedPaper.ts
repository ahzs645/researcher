import { createPaperTextPrinter } from '@/local-db/research/manuscript/printPaperReferences';
import { type PaperRecords } from '@/local-db/research/history/researchHistoryPaperRecords';
import {
  type ManuscriptBundle,
  slugifyTitle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';

import {
  mergePrintBlocks,
  type PaperChange,
  type PrintBlock,
} from './markup/blockMarkup';
import { type RevisionStamp } from './markup/wordInline';
import { createWordMarkup } from './markup/wordMarkup';
import { describeNumbersOfVersions, paperVersionBundles } from './paperVersion';
import { type PrintedPage, printedPages } from './passageLocation';

export type MarkedFile = { name: string; bytes: Uint8Array };

type MarkedFiles = {
  files: MarkedFile[];
  changes: PaperChange[];
  // Changes the files cannot show, in words.
  notes: string[];
};

export type MarkedPaper = MarkedFiles & {
  // Numbers that are not certain to be the ones a version was sent with.
  numberNotes: string[];
};

const blobBytes = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await new Response(blob).arrayBuffer());

const loadPdfExport = () =>
  import('@/local-db/research/manuscript/manuscriptPdfExport');

const mergeVersions = async (
  before: ManuscriptBundle,
  after: ManuscriptBundle,
) => {
  const { prepareManuscriptPrint } = await loadPdfExport();
  const oldPrint = await prepareManuscriptPrint(before);
  const print = await prepareManuscriptPrint(after);
  // The exporters read these blocks; BlockNote's own type for them depends on
  // its schema and says no more.
  const markup = mergePrintBlocks(
    oldPrint.blocks as unknown as PrintBlock[],
    print.blocks as unknown as PrintBlock[],
  );
  return { print, markup };
};

const markPart = async (
  before: ManuscriptBundle,
  after: ManuscriptBundle,
  base: string,
  stamp: RevisionStamp,
): Promise<MarkedFiles> => {
  const { print, markup } = await mergeVersions(before, after);
  const { exportManuscriptPrintToPdfBlob } = await loadPdfExport();
  const pdf = await exportManuscriptPrintToPdfBlob(
    { ...print, blocks: markup.blocks as unknown as typeof print.blocks },
    { revisionByBlockId: markup.revisionByBlockId },
  );
  const { exportManuscriptToDocxBlob } = await import(
    '@/local-db/research/manuscript/manuscriptDocxExport'
  );
  const oldWord = await blobBytes(await exportManuscriptToDocxBlob(before));
  const word = await blobBytes(await exportManuscriptToDocxBlob(after));
  const { bytes, isExact } = createWordMarkup(oldWord, word, stamp);
  return {
    files: [
      { name: `${base}-marked-up.pdf`, bytes: await blobBytes(pdf) },
      { name: `${base}-marked-up.docx`, bytes },
    ],
    changes: markup.changes,
    notes: [
      ...markup.notes,
      ...(isExact
        ? []
        : [
            `Accepting or rejecting every change in ${base}-marked-up.docx does not give exactly the new or the old version. Compare it with the revised paper before you send it.`,
          ]),
    ],
  };
};

export const createMarkedPaper = async ({
  before,
  after,
  style,
  stamp,
}: {
  before: PaperRecords;
  after: PaperRecords;
  // Of both versions: a journal's form is not a change to the paper.
  style: JournalStyle;
  stamp: RevisionStamp;
}): Promise<MarkedPaper> => {
  const old = await paperVersionBundles(before, style);
  const current = await paperVersionBundles(after, style);
  const base = slugifyTitle(current.whole.metadata.title);
  const numberNotes = describeNumbersOfVersions(old.whole, current.whole);
  const main = {
    ...(await markPart(old.main, current.main, base, stamp)),
    numberNotes,
  };
  if (old.supplement === null || current.supplement === null) {
    return old.supplement === current.supplement
      ? main
      : {
          ...main,
          notes: [
            ...main.notes,
            current.supplement === null
              ? 'The supplement is gone. There is no marked-up file for it.'
              : 'The supplement is new as a whole. There is no marked-up file for it.',
          ],
        };
  }
  const supplement = await markPart(
    old.supplement,
    current.supplement,
    `${base}-supplement`,
    stamp,
  );
  const isChanged =
    supplement.changes.length > 0 || supplement.notes.length > 0;
  return {
    files: [...main.files, ...(isChanged ? supplement.files : [])],
    changes: [
      ...main.changes,
      ...supplement.changes.map((change) => ({
        ...change,
        id: `supplement-${change.id}`,
        under: `Supplement: ${change.under}`,
      })),
    ],
    notes: [...main.notes, ...supplement.notes],
    numberNotes,
  };
};

export type RevisedPaper = {
  // What changed since the paper was sent, to choose from in a reply.
  changes: PaperChange[];
  // Read for where its lines are.
  pages: PrintedPage[];
  numberNotes: string[];
  // Another text as this paper would print it.
  print: (text: string) => string;
};

export const readRevisedPaper = async (
  before: PaperRecords | null,
  after: PaperRecords,
  style: JournalStyle,
): Promise<RevisedPaper> => {
  const { exportManuscriptToPdfBlob } = await loadPdfExport();
  const old = before === null ? null : await paperVersionBundles(before, style);
  const { whole, main } = await paperVersionBundles(after, style);
  let pages: PrintedPage[] = [];
  await exportManuscriptToPdfBlob(main, {
    onLayout: (layout) => {
      pages = printedPages(layout);
    },
  });
  return {
    changes:
      old === null ? [] : (await mergeVersions(old.main, main)).markup.changes,
    pages,
    numberNotes: describeNumbersOfVersions(old?.whole ?? null, whole),
    print: createPaperTextPrinter(whole),
  };
};
