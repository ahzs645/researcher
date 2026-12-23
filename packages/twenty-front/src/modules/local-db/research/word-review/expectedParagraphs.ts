import { isNonEmptyString } from '@sniptt/guards';

import {
  manuscriptSectionsForExport,
  referenceKeyOf,
  sectionHeadingLevel,
  type ManuscriptBundle,
} from '@/local-db/research/manuscript/manuscriptAssembly';
import { CITATION_ANCHOR_PATTERN } from '@/local-db/research/manuscript/manuscriptCitations';
import { type KnownCitationKeys } from '@/local-db/research/manuscript/manuscriptCitationTokens';
import { CROSS_REF_ANCHOR_PATTERN } from '@/local-db/research/manuscript/manuscriptCrossReference';
import {
  inlineMarkupToPlainText,
  markInlineText,
} from '@/local-db/research/manuscript/manuscriptInlineMath';
import { missingValueText } from '@/local-db/research/paper-text/fillNamedValues';
import { createPaperTextContext } from '@/local-db/research/paper-text/resolvePaperText';
import {
  buildSectionReferences,
  resolveSectionReferences,
} from '@/local-db/research/manuscript/manuscriptSectionReferences';
import { type NumberedFigure } from '@/local-db/research/manuscript/manuscriptTypes';

import { findHiddenText, hideText } from './hiddenText';
import {
  listTableCells,
  splitSource,
  type SourceBlock,
  type SourceSegment,
} from './sourceBlocks';
import {
  findLiveRanges,
  tokenizeSource,
  type SourceToken,
} from './sourceTokens';
import {
  type HiddenText,
  sourceFieldKey,
  type SourceBlockKind,
  type SourceField,
} from './wordReviewTypes';

// One paragraph the export should have printed, and how it reads in source.
export type ExpectedParagraph = {
  key: string;
  kind: SourceBlockKind;
  start: number;
  end: number;
  tokens: SourceToken[];
  cell?: { row: number; column: number };
};

export type ExpectedItem =
  | { kind: 'PARAGRAPH'; paragraph: ExpectedParagraph }
  | { kind: 'TABLE'; cells: ExpectedParagraph[] };

const plainLabel = (label: string): string =>
  inlineMarkupToPlainText(markInlineText(label)).replace(/[*_]/g, '');

// The citations and cross-references of a printed text, as they were printed.
const printedLabels = (
  printed: string,
): { citations: string[]; crossReferences: string[] } => ({
  citations: [...printed.matchAll(CITATION_ANCHOR_PATTERN)].map((match) =>
    plainLabel(match[2]),
  ),
  crossReferences: [...printed.matchAll(CROSS_REF_ANCHOR_PATTERN)].map(
    (match) => plainLabel(match[2]),
  ),
});

const labelTokens = (
  tokens: SourceToken[],
  labels: { citations: string[]; crossReferences: string[] },
  knownPrint: (token: SourceToken) => string | undefined,
): SourceToken[] =>
  tokens.map((token) => {
    if (token.kind !== 'LIVE') return token;
    const known = knownPrint(token);
    const expected =
      known !== undefined
        ? known
        : token.live === 'CITATION'
          ? labels.citations.shift()
          : token.live === 'CROSS_REFERENCE'
            ? labels.crossReferences.shift()
            : token.live === 'EQUATION'
              ? '\uFFFC'
              : undefined;
    return expected === undefined ? token : { ...token, expected };
  });

const label = (at: number, expected?: string): SourceToken => ({
  kind: 'LIVE',
  live: 'LABEL',
  start: at,
  end: at,
  ...(expected === undefined ? {} : { expected }),
});

export const knownCitationKeys = (
  bundle: Pick<ManuscriptBundle, 'sourceInput'>,
): KnownCitationKeys =>
  new Set(bundle.sourceInput.references.map(referenceKeyOf));

// Every paragraph of the paper in printing order. `bundle` was made with
// citation anchors, which say how each citation was printed.
export const listExpectedParagraphs = (
  bundle: ManuscriptBundle,
): {
  items: ExpectedItem[];
  sources: Record<string, string>;
  hidden: Record<string, HiddenText[]>;
} => {
  // Changes go back into the text as it is stored, with the names of its
  // numbers and both sides of its optional passages. The bundle itself was made
  // from the printed text.
  const {
    manuscript,
    figures,
    sections: storedSections,
  } = bundle.sourceInput.storedInput ?? bundle.sourceInput;
  const { isGroupOn } = createPaperTextContext({ manuscript, figures: [] });
  const { switchedOffParts, values } = bundle.paperText;
  const knownKeys = knownCitationKeys(bundle);
  const sources: Record<string, string> = {};
  const hidden: Record<string, HiddenText[]> = {};
  const items: ExpectedItem[] = [];

  // The text as it is kept, and the same with what did not print blanked out.
  const keepSource = (field: SourceField, source: string): string => {
    const key = sourceFieldKey(field);
    const ranges = findHiddenText(source, { isGroupOn, switchedOffParts });
    sources[key] = source;
    if (ranges.length > 0) hidden[key] = ranges;
    return hideText(source, ranges);
  };
  const sectionReferences = buildSectionReferences(
    manuscriptSectionsForExport(bundle.sourceInput),
    bundle.style,
    sectionHeadingLevel,
  );
  // The paper's own numbers and the places of its sections print the same
  // everywhere, so they need no anchor in the printed text.
  const knownPrintIn =
    (source: string) =>
    (token: SourceToken): string | undefined => {
      if (token.kind !== 'LIVE') return undefined;
      const written = source.slice(token.start, token.end);
      if (token.live === 'CROSS_REFERENCE') {
        return /^\[#sec:/i.test(written)
          ? resolveSectionReferences(
              source.slice(0, token.end),
              sectionReferences,
            ).text.slice(
              resolveSectionReferences(
                source.slice(0, token.start),
                sectionReferences,
              ).text.length,
            )
          : undefined;
      }
      if (token.live !== 'VALUE') return undefined;
      const name = written.replace(/[{}\s]/g, '');
      const state = values.get(name);
      return state === undefined || state.status === 'MISSING'
        ? missingValueText(name)
        : plainLabel(state.text);
    };

  const paragraphOf = (
    field: SourceField,
    block: SourceBlock,
    tokens: SourceToken[],
  ): ExpectedParagraph => ({
    key: sourceFieldKey(field),
    kind: block.kind,
    start: block.start,
    end: block.end,
    tokens,
    ...(block.cell === undefined ? {} : { cell: block.cell }),
  });
  const wholeText = (
    field: SourceField,
    stored: string,
    kind: SourceBlockKind,
    printed: string,
    { before, after }: { before?: SourceToken; after?: SourceToken } = {},
  ) => {
    const source = keepSource(field, stored);
    const live = findLiveRanges(source, knownKeys);
    const end = source.length;
    items.push({
      kind: 'PARAGRAPH',
      paragraph: paragraphOf(field, { kind, start: 0, end, textStart: 0 }, [
        ...(before === undefined ? [] : [before]),
        ...labelTokens(
          tokenizeSource(source, { start: 0, end }, live),
          printedLabels(printed),
          knownPrintIn(source),
        ),
        ...(after === undefined ? [] : [after]),
      ]),
    });
  };
  const tableItem = (
    field: SourceField,
    source: string,
    cells: SourceBlock[],
    printed: { citations: string[]; crossReferences: string[] },
  ) => {
    const live = findLiveRanges(source, knownKeys);
    items.push({
      kind: 'TABLE',
      cells: cells.map((cell) =>
        paragraphOf(
          field,
          cell,
          labelTokens(
            tokenizeSource(
              source,
              { start: cell.textStart, end: cell.end },
              live,
            ),
            printed,
            knownPrintIn(source),
          ),
        ),
      ),
    });
  };

  const addFigure = (figure: NumberedFigure) => {
    const stored = figures.find(({ id }) => id === figure.id) ?? figure;
    const isEquation = figure.assetKind === 'EQUATION';
    const addCaption = () => {
      const field = isNonEmptyString(figure.caption) ? 'caption' : 'name';
      const source = stored[field] ?? '';
      if (isEquation && field === 'name') return;
      wholeText(
        { objectName: 'figure', recordId: figure.id, field },
        source,
        'CAPTION',
        figure.caption ?? '',
        isEquation
          ? {}
          : {
              before: label(0, `${figure.label}. `),
              after: label(
                source.length,
                isNonEmptyString(figure.credit)
                  ? ` Credit: ${figure.credit}`
                  : '',
              ),
            },
      );
    };
    if (figure.assetKind === 'TABLE') {
      const addTable = () => {
        const field: SourceField = {
          objectName: 'figure',
          recordId: figure.id,
          field: 'tableData',
        };
        const source = keepSource(field, stored.tableData ?? '');
        const cells = listTableCells(source);
        if (cells.length === 0) return;
        tableItem(field, source, cells, printedLabels(figure.tableData ?? ''));
      };
      if (bundle.style.tableCaptionPosition === 'BELOW') {
        addTable();
        addCaption();
      } else {
        addCaption();
        addTable();
      }
      return;
    }
    if (isEquation && isNonEmptyString(stored.equationLatex)) {
      const field: SourceField = {
        objectName: 'figure',
        recordId: figure.id,
        field: 'equationLatex',
      };
      const end = keepSource(field, stored.equationLatex).length;
      items.push({
        kind: 'PARAGRAPH',
        paragraph: paragraphOf(
          field,
          { kind: 'EQUATION', start: 0, end, textStart: 0 },
          [{ kind: 'LIVE', live: 'EQUATION', start: 0, end }],
        ),
      });
    }
    addCaption();
  };

  wholeText(
    { objectName: 'manuscript', recordId: manuscript.id, field: 'name' },
    manuscript.name ?? '',
    'TITLE',
    '',
  );

  const sections = manuscriptSectionsForExport({
    ...bundle.sourceInput,
  }).map(({ id }) => storedSections.find((section) => section.id === id));
  let segments: SourceSegment[] = [];
  let content = '';
  let contentField: SourceField | undefined;
  let labels = printedLabels('');
  let sectionIndex = -1;

  const addSegment = (segment: SourceSegment) => {
    if (contentField === undefined) return;
    const live = findLiveRanges(content, knownKeys);
    let row: SourceBlock[] = [];
    const flushTable = () => {
      if (row.length > 0 && contentField !== undefined) {
        tableItem(contentField, content, row, labels);
      }
      row = [];
    };
    for (const block of segment.blocks) {
      if (block.kind === 'CELL') {
        const isNewTable =
          block.cell?.row === 0 && block.cell.column === 0 && row.length > 0;
        if (isNewTable) flushTable();
        row.push(block);
        continue;
      }
      flushTable();
      const isWholeLive = block.kind === 'EQUATION' || block.kind === 'CODE';
      const tokens: SourceToken[] = isWholeLive
        ? [
            {
              kind: 'LIVE',
              live: block.kind === 'CODE' ? 'CODE' : 'EQUATION',
              start: block.start,
              end: block.end,
            },
          ]
        : [
            // A subheading may be printed with its number.
            ...(block.kind === 'HEADING' ? [label(block.textStart)] : []),
            ...labelTokens(
              tokenizeSource(
                content,
                { start: block.textStart, end: block.end },
                live,
              ),
              labels,
              knownPrintIn(content),
            ),
          ];
      items.push({
        kind: 'PARAGRAPH',
        paragraph: paragraphOf(contentField, block, tokens),
      });
    }
    flushTable();
  };

  bundle.nodes.forEach((node, nodeIndex) => {
    switch (node.kind) {
      case 'heading': {
        const section = sections[sectionIndex + 1];
        const name =
          section === undefined
            ? undefined
            : isNonEmptyString(section.name)
              ? section.name
              : (section.sectionType ?? 'Section');
        // The export's own headings, "References" among them, are no section.
        if (
          section === undefined ||
          node.text !== name ||
          node.numbering === undefined
        ) {
          segments = [];
          return;
        }
        sectionIndex += 1;
        if (isNonEmptyString(section.name)) {
          wholeText(
            {
              objectName: 'manuscriptSection',
              recordId: section.id,
              field: 'name',
            },
            section.name,
            'SECTION_HEADING',
            '',
            { before: label(0) },
          );
        }
        contentField = {
          objectName: 'manuscriptSection',
          recordId: section.id,
          field: 'content',
        };
        content = keepSource(contentField, section.content ?? '');
        segments = splitSource(content);
        const nextHeading = bundle.nodes.findIndex(
          (other, index) => index > nodeIndex && other.kind === 'heading',
        );
        labels = printedLabels(
          bundle.nodes
            .slice(nodeIndex, nextHeading < 0 ? undefined : nextHeading)
            .map((other) => (other.kind === 'prose' ? other.markdown : ''))
            .join('\n'),
        );
        return;
      }
      case 'prose': {
        let segment = segments.shift();
        while (segment !== undefined && segment.blocks.length === 0) {
          segment = segments.shift();
        }
        if (segment !== undefined) addSegment(segment);
        return;
      }
      case 'figure':
      case 'table':
      case 'equation':
        addFigure(node.figure);
        return;
      case 'bibliography':
        return;
    }
  });
  return { items, sources, hidden };
};
