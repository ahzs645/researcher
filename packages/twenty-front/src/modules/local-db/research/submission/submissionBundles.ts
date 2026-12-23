import {
  buildManuscriptBundle,
  type BuildBundleInput,
  type ManuscriptBundle,
  type ManuscriptDocNode,
  referenceKeyOf,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import {
  keepPreparedCitations,
  prepareManuscriptBundleWithCsl,
} from '@/local-db/research/manuscript/manuscriptCslIntegration';
import { extractCitationKeys } from '@/local-db/research/manuscript/manuscriptCrossReference';
import { type NumberedFigure } from '@/local-db/research/manuscript/manuscriptTypes';

import {
  paperTextContextOf,
  resolvePaperText,
} from '@/local-db/research/paper-text/resolvePaperText';

import { type JournalPackageDefinition } from './journalPackageDefinition';
import { arrangeJournalStatements } from './journalStatements';
import { printedSectionText } from './printedSectionText';

// The paper as its journal takes it, in one piece and in two. Everything is
// numbered while the paper is whole, so “Fig. S2” in the text and “Fig. 3” in
// the supplement keep their numbers when the supplement becomes its own file.

export type SubmissionBundles = {
  whole: ManuscriptBundle;
  main: ManuscriptBundle;
  supplement: ManuscriptBundle | null;
};

// Numbers are filled in and switched-off parts taken out first: a statement
// that is off must not count as written, and a heading typed inside a passage
// that is off is no statement either.
export const arrangeForJournal = (
  input: BuildBundleInput,
  definition: JournalPackageDefinition,
  competingInterests?: string | null,
): BuildBundleInput => {
  const printed = resolvePaperText(input);
  return {
    ...printed,
    sections: arrangeJournalStatements(
      printed.sections,
      definition.statements,
      printedSectionText(
        { content: competingInterests },
        paperTextContextOf(printed.manuscript, printed.paperText),
      ),
    ),
  };
};

const SUPPLEMENT_HEADING: Pick<
  Extract<ManuscriptDocNode, { kind: 'heading' }>,
  'level' | 'text'
> = { level: 1, text: 'Supplementary Material' };

const figuresIn = (nodes: ManuscriptDocNode[]): Set<string> =>
  new Set(
    nodes.flatMap((node) =>
      node.kind === 'figure' ||
      node.kind === 'table' ||
      node.kind === 'equation'
        ? [node.figure.id]
        : [],
    ),
  );

const citedIn = (
  bundle: ManuscriptBundle,
  isInPart: (part: { placement: string }) => boolean,
  figureIds: ReadonlySet<string>,
): Set<string> => {
  const known = new Map(
    bundle.sourceInput.references.map((reference) => [
      referenceKeyOf(reference),
      reference,
    ]),
  );
  const { sections, figures } = bundle.sourceInput;
  return new Set(
    [
      ...sections
        .filter((section) => section.includeInExport !== false)
        .filter(({ placement }) => isInPart({ placement: placement ?? 'MAIN' }))
        .map(({ content }) => content),
      ...figures
        .filter(({ id }) => figureIds.has(id))
        .flatMap(({ caption, tableData }) => [caption, tableData]),
    ].flatMap((text) => extractCitationKeys(text ?? '', known)),
  );
};

const partOf = (
  whole: ManuscriptBundle,
  nodes: ManuscriptDocNode[],
  figureIds: ReadonlySet<string>,
  keys: string[],
  style: ManuscriptBundle['style'],
): ManuscriptBundle => {
  const inPart = ({ id }: Pick<NumberedFigure, 'id'>) => figureIds.has(id);
  return keepPreparedCitations(
    {
      ...whole,
      style,
      nodes,
      numberedFigures: whole.numberedFigures.filter(inPart),
      printedReferenceKeys: keys,
      bibliography: whole.bibliography.filter(({ key }) => keys.includes(key)),
    },
    whole,
  );
};

export const splitSupplement = (whole: ManuscriptBundle): SubmissionBundles => {
  const boundary = whole.nodes.findIndex(
    (node) =>
      node.kind === 'heading' &&
      node.level === SUPPLEMENT_HEADING.level &&
      node.text === SUPPLEMENT_HEADING.text,
  );
  if (boundary === -1) return { whole, main: whole, supplement: null };

  const mainNodes = whole.nodes.slice(0, boundary);
  const supplementNodes = whole.nodes.slice(boundary + 1);
  const supplementFigureIds = figuresIn(supplementNodes);
  const mainFigureIds = new Set(
    whole.numberedFigures
      .map(({ id }) => id)
      .filter((id) => !supplementFigureIds.has(id)),
  );
  const citedInMain = citedIn(
    whole,
    ({ placement }) => placement !== 'SUPPLEMENT',
    mainFigureIds,
  );
  const citedInSupplement = citedIn(
    whole,
    ({ placement }) => placement === 'SUPPLEMENT',
    supplementFigureIds,
  );
  // Numbered references keep one list: renumbering one of the two files would
  // make its [3] mean something else than the other's.
  const isNumbered = (whole.style.citationMode ?? 'NUMERIC') !== 'AUTHOR_DATE';
  const mainKeys = whole.printedReferenceKeys.filter(
    (key) => isNumbered || citedInMain.has(key) || !citedInSupplement.has(key),
  );
  const supplementKeys = isNumbered
    ? []
    : whole.printedReferenceKeys.filter((key) => citedInSupplement.has(key));

  const main = partOf(
    whole,
    mainNodes.flatMap((node): ManuscriptDocNode[] => {
      if (node.kind !== 'bibliography') return [node];
      return [
        {
          ...node,
          entries: node.entries.filter(({ key }) => mainKeys.includes(key)),
        },
      ];
    }),
    mainFigureIds,
    mainKeys,
    whole.style,
  );
  const entries = whole.bibliography.filter(({ key }) =>
    supplementKeys.includes(key),
  );
  const supplement = partOf(
    whole,
    [
      ...supplementNodes,
      ...(entries.length > 0
        ? [
            {
              kind: 'heading' as const,
              level: 2 as const,
              text: 'References',
              numbering: 'NONE' as const,
            },
            { kind: 'bibliography' as const, entries },
          ]
        : []),
    ],
    supplementFigureIds,
    supplementKeys,
    {
      ...whole.style,
      // Copernicus puts its own title page on the supplement and asks authors
      // to leave the title, authors and contact address out of it.
      titlePageTemplate: 'NONE',
      frontMatterLayout: 'INLINE',
      lineNumbering: false,
    },
  );
  return { whole, main, supplement };
};

export const buildSubmissionBundles = async (
  input: BuildBundleInput,
  definition: JournalPackageDefinition,
  competingInterests?: string | null,
): Promise<SubmissionBundles> =>
  splitSupplement(
    await prepareManuscriptBundleWithCsl(
      buildManuscriptBundle(
        arrangeForJournal(input, definition, competingInterests),
      ),
    ),
  );
