import {
  BlockNoteEditor,
  BlockNoteSchema,
  createPageBreakBlockSpec,
  defaultBlockSpecs,
} from '@blocknote/core';
import { isNonEmptyString } from '@sniptt/guards';

import { type ManuscriptBundle } from './manuscriptAssembly';
import { bibliographyHtmlToInlineRuns } from './manuscriptCitations';
import { formatManuscriptAuthorLine } from './manuscriptContributors';
import { createHeadingNumberer } from './manuscriptHeadingNumbers';
import { resolveFigureImage } from './manuscriptImages';
import {
  carryScriptsAcrossRuns,
  markInlineText,
  markScriptTags,
  wrapInlineMath,
} from './manuscriptInlineMath';
import { splitLatexEquationTag } from './manuscriptLatexMath';
import {
  createMathProtection,
  protectMarkdownMath,
} from './manuscriptMathProtection';
import { wrapManuscriptScript } from './manuscriptScripts';
import { parseManuscriptTableGrid } from './manuscriptTableGrid';
import { titlePageSpacerLineCount } from './manuscriptTitlePage';
import { PRINTABLE_WIDTH_PX } from './manuscriptPageMetrics';
import { type NumberedFigure } from './manuscriptTypes';

// Build a BlockNote document from the neutral document-node model. Shared by the
// DOCX and PDF exporters (and any future block-based engine) so figures become
// embedded images and tables become real tables in *both* outputs — one block
// builder, one source of truth.

const exportBlockNoteSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    pageBreak: createPageBreakBlockSpec(),
  },
});

const createExportEditor = () =>
  BlockNoteEditor.create({ schema: exportBlockNoteSchema });

type ExportEditor = ReturnType<typeof createExportEditor>;
type ExportPartialBlock = Parameters<ExportEditor['replaceBlocks']>[1][number];

const captionText = (figure: NumberedFigure): string =>
  markInlineText(
    [
      `${figure.label}.`,
      isNonEmptyString(figure.caption)
        ? figure.caption
        : isNonEmptyString(figure.name)
          ? figure.name
          : '',
      isNonEmptyString(figure.credit) ? `Credit: ${figure.credit}` : '',
    ]
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .join(' '),
  );

const figureCaptionBlock = (figure: NumberedFigure): ExportPartialBlock => ({
  type: 'paragraph',
  props: { textColor: 'figure-caption' },
  content: captionText(figure),
});

const figureToBlocks = (
  figure: NumberedFigure,
  captionPosition: string | null | undefined,
): ExportPartialBlock[] => {
  const image = resolveFigureImage(figure);
  if (image.kind !== 'none') {
    const widthPercent = Math.min(
      100,
      Math.max(10, figure.widthPercent ?? 100),
    );
    const imageBlock: ExportPartialBlock = {
      type: 'image',
      props: {
        url: image.src,
        name: figure.altText ?? figure.name ?? '',
        caption: captionPosition === 'ABOVE' ? '' : captionText(figure),
        // BlockNote otherwise exports at the image's raw pixel width. Keep
        // figures within the printable column, which is narrower on A4.
        previewWidth: Math.round(PRINTABLE_WIDTH_PX * (widthPercent / 100)),
      },
    };
    return captionPosition === 'ABOVE'
      ? [figureCaptionBlock(figure), imageBlock]
      : [imageBlock];
  }
  return [figureCaptionBlock(figure)];
};

const tableCaptionBlock = (figure: NumberedFigure): ExportPartialBlock => ({
  type: 'paragraph',
  props: { textColor: 'table-caption' },
  content: captionText(figure),
});

// A numbered equation travels to the DOCX mapper as a single 'equation'
// paragraph, so the LaTeX body and its label share one line. BlockNote props
// are a closed set, so the label rides in the content behind an invisible
// separator that cannot occur in LaTeX.
export const EQUATION_LABEL_SEPARATOR = '⁣';

const equationToBlocks = (figure: NumberedFigure): ExportPartialBlock[] => {
  const latex = (figure.equationLatex ?? '').trim();
  if (latex.length === 0) return [];
  const blocks: ExportPartialBlock[] = [
    {
      type: 'paragraph',
      props: { textColor: 'equation' },
      content: `${latex}${EQUATION_LABEL_SEPARATOR}${figure.label}`,
    },
  ];
  if (isNonEmptyString(figure.caption)) {
    blocks.push({
      type: 'paragraph',
      props: { textColor: 'table-caption' },
      content: markInlineText(figure.caption),
    });
  }
  return blocks;
};

const tableToBlocks = (
  figure: NumberedFigure,
  captionPosition: string | null | undefined,
): ExportPartialBlock[] => {
  const blocks: ExportPartialBlock[] = [];
  if (captionPosition !== 'BELOW') blocks.push(tableCaptionBlock(figure));
  const grid = parseManuscriptTableGrid(figure.tableData);
  if (grid.rows.length > 0 && grid.columnCount > 0) {
    // BlockNote's DOCX mapper treats these values as CSS pixels and converts
    // them to twips, so this is the usable width of the page with one-inch
    // margins — it stops tables shrinking to fit their content. A4 is the
    // narrower of the two page sizes the exporters produce, so it sets the
    // number: 600 px is 450 pt, and A4 less its margins is 451.
    const columnWidth = Math.floor(PRINTABLE_WIDTH_PX / grid.columnCount);
    blocks.push({
      type: 'table',
      content: {
        type: 'tableContent',
        columnWidths: Array.from(
          { length: grid.columnCount },
          () => columnWidth,
        ),
        headerRows: grid.headerRows,
        // Covered cells are already folded into their anchor, so a merged
        // header reaches Word as one cell with a real gridSpan.
        rows: grid.rows.map((cells) => ({
          cells: cells.map((cell) => ({
            type: 'tableCell' as const,
            props: { colspan: cell.colSpan, rowspan: cell.rowSpan },
            content: [
              {
                type: 'text' as const,
                text: markInlineText(cell.text),
                styles: {},
              },
            ],
          })),
        })),
      },
    });
  }
  if (captionPosition === 'BELOW') blocks.push(tableCaptionBlock(figure));
  return blocks;
};

// Applies `map` to every piece of text in a parsed block, its nested list items
// and links included.
const mapBlockText = <T>(value: T, map: (text: string) => string): T => {
  if (Array.isArray(value)) {
    return value.map((item) => mapBlockText(item, map)) as T;
  }
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      typeof item === 'string' && (key === 'text' || key === 'content')
        ? map(item)
        : ['content', 'children', 'rows', 'cells'].includes(key)
          ? mapBlockText(item, map)
          : item,
    ]),
  ) as T;
};

// LaTeX is not Markdown: the parser would eat the backslash of `\tau` and read
// `_i …_` as emphasis. Maths leaves the text before the parser sees it and
// comes back as marked runs.
const parseProse = (
  editor: ExportEditor,
  markdown: string,
): ExportPartialBlock[] => {
  const { stash, restore } = createMathProtection(markdown);
  const protectedMarkdown = markScriptTags(
    protectMarkdownMath(markdown, (source) =>
      stash(wrapInlineMath(source.replace(/^\$+|\$+$/g, ''))),
    ),
  );
  return editor
    .tryParseMarkdownToBlocks(protectedMarkdown)
    .map((block) =>
      mapBlockText(block, carryScriptsAcrossRuns(restore)),
    ) as ExportPartialBlock[];
};

const proseToBlocks = (
  editor: ExportEditor,
  markdown: string,
  bodyAlignment: 'left' | 'justify',
  isAbstract: boolean,
): ExportPartialBlock[] => {
  const blocks: ExportPartialBlock[] = [];
  const paragraphProps = {
    textAlignment: bodyAlignment,
    ...(isAbstract ? { textColor: 'abstract-body' } : {}),
  } as const;
  const pushProse = (prose: string) => {
    if (prose.trim().length === 0) return;
    blocks.push(
      ...parseProse(editor, prose.trim()).map((block) =>
        block.type === 'paragraph'
          ? { ...block, props: { ...block.props, ...paragraphProps } }
          : block,
      ),
    );
  };
  const displayMath = /\$\$([\s\S]*?)\$\$/g;
  let cursor = 0;

  for (const match of markdown.matchAll(displayMath)) {
    pushProse(markdown.slice(cursor, match.index));
    const { latex, label } = splitLatexEquationTag(match[1]);
    if (latex.length > 0) {
      blocks.push({
        type: 'paragraph',
        props: { ...paragraphProps, textColor: 'equation' },
        content:
          label === undefined
            ? latex
            : `${latex}${EQUATION_LABEL_SEPARATOR}${label}`,
      });
    }
    cursor = match.index + match[0].length;
  }
  pushProse(markdown.slice(cursor));
  return blocks;
};

const pageBreakBlock = (): ExportPartialBlock => ({ type: 'pageBreak' });

// A blank centred paragraph — the vertical space a cover page is built from.
// A no-break space, not an empty string: react-pdf gives a text node with no
// characters no line box at all, so an empty paragraph was worth nothing and a
// twelve-line gap collapsed to almost nothing.
const titlePageSpacerBlock = (): ExportPartialBlock => ({
  type: 'paragraph',
  props: { textAlignment: 'center', textColor: 'title-line' },
  content: '\u00a0',
});

const affiliationParagraph = (
  content: string,
  textAlignment: 'left' | 'center' | 'right',
  useSuperscriptNumber: boolean,
): ExportPartialBlock => ({
  type: 'paragraph',
  props: { textAlignment, textColor: 'affiliation-line' },
  content: [
    {
      type: 'text',
      text: useSuperscriptNumber
        ? content.replace(/^(\d+)(?=\s)/, (number) =>
            wrapManuscriptScript(number, 'SUPERSCRIPT'),
          )
        : content,
      styles: { italic: true },
    },
  ],
});

const titlePageBlocks = (
  bundle: ManuscriptBundle,
  isThesisTitlePage: boolean,
): ExportPartialBlock[] => {
  const blocks: ExportPartialBlock[] = [
    {
      type: 'heading',
      props: { level: 1, textAlignment: 'center' },
      content: markInlineText(bundle.metadata.title),
    },
  ];
  if (isThesisTitlePage) blocks.push(titlePageSpacerBlock());
  if (isNonEmptyString(bundle.metadata.authors)) {
    blocks.push({
      type: 'paragraph',
      props: { textAlignment: 'center', textColor: 'author-line' },
      content: [
        {
          type: 'text',
          text: formatManuscriptAuthorLine(
            bundle.metadata.authors,
            bundle.metadata.affiliations,
          ),
          styles: { bold: true },
        },
      ],
    });
  }
  const affiliationAlignment = isThesisTitlePage
    ? 'center'
    : bundle.style.affiliationAlignment === 'CENTER'
      ? 'center'
      : bundle.style.affiliationAlignment === 'RIGHT'
        ? 'right'
        : 'left';
  if (isNonEmptyString(bundle.metadata.affiliations)) {
    blocks.push(
      ...bundle.metadata.affiliations
        .split(/\r?\n|[;,]\s*(?=\d+\s)/)
        .map((affiliation) => affiliation.trim())
        .filter((affiliation) => affiliation.length > 0)
        .map((affiliation) =>
          affiliationParagraph(
            affiliation,
            affiliationAlignment,
            !isThesisTitlePage &&
              bundle.style.affiliationNumberStyle !== 'BASELINE',
          ),
        ),
    );
  }
  blocks.push(
    ...bundle.metadata.titlePageExtraLines
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .flatMap((line): ExportPartialBlock[] => {
        // A `---` line is vertical space, which is how a cover page pushes its
        // degree and institution blocks apart; `--- 6` is six of them.
        const spacerLines = titlePageSpacerLineCount(line);
        return spacerLines === null
          ? [
              {
                type: 'paragraph',
                props: {
                  textAlignment: affiliationAlignment,
                  textColor: 'title-line',
                },
                content: line,
              },
            ]
          : Array.from({ length: spacerLines }, titlePageSpacerBlock);
      }),
  );
  if (isNonEmptyString(bundle.metadata.correspondingAuthor)) {
    blocks.push({
      type: 'paragraph',
      props: { textAlignment: 'center' },
      content: bundle.metadata.correspondingAuthor,
    });
  }
  return blocks;
};

const bundleToBlocks = (
  editor: ExportEditor,
  bundle: ManuscriptBundle,
): ExportPartialBlock[] => {
  // A thesis cover page centres everything and separates its groups with
  // deliberate vertical space; a journal masthead runs the affiliations under
  // the author line in the journal's own alignment.
  const isThesisTitlePage = bundle.style.titlePageTemplate === 'THESIS';
  const blocks: ExportPartialBlock[] =
    bundle.style.titlePageTemplate === 'NONE'
      ? []
      : titlePageBlocks(bundle, isThesisTitlePage);

  const frontMatterLayout = bundle.style.frontMatterLayout ?? 'INLINE';
  // Two independent decisions: does the body start after the title block, and
  // does it start after the abstract. "Separate title and abstract" is both.
  const breaksAfterTitlePage =
    frontMatterLayout === 'SEPARATE_TITLE_PAGE' ||
    frontMatterLayout === 'SEPARATE_TITLE_AND_ABSTRACT';
  const breaksAfterAbstract =
    frontMatterLayout === 'TITLE_WITH_ABSTRACT' ||
    frontMatterLayout === 'SEPARATE_TITLE_AND_ABSTRACT';
  if (breaksAfterTitlePage) {
    blocks.push(pageBreakBlock());
  }

  const numberer = createHeadingNumberer(bundle.style);
  let abstractSeen = false;
  let currentSectionIsAbstract = false;
  let bodyPageStarted = !breaksAfterAbstract;
  const bodyAlignment =
    bundle.style.bodyAlignment === 'JUSTIFIED' ? 'justify' : 'left';
  const figurePageLayout = bundle.style.figurePageLayout ?? 'INLINE';
  const supplementStartsOnNewPage = ['NEW_COVER_PAGE', 'NEW_PAGE'].includes(
    bundle.style.supplementStartLayout ?? '',
  );
  const includeSupplementCover =
    bundle.style.supplementCoverPage ??
    bundle.style.supplementStartLayout === 'NEW_COVER_PAGE';
  let preparedSupplementCoverNeedsTrailingPageBreak = false;
  const pushPageBreakUnlessPresent = () => {
    if (blocks[blocks.length - 1]?.type !== 'pageBreak') {
      blocks.push(pageBreakBlock());
    }
  };

  for (let nodeIndex = 0; nodeIndex < bundle.nodes.length; nodeIndex += 1) {
    const node = bundle.nodes[nodeIndex];
    switch (node.kind) {
      case 'heading':
        if (
          /^(supplementary material|supplementary information)$/i.test(
            node.text.trim(),
          )
        ) {
          if (supplementStartsOnNewPage) pushPageBreakUnlessPresent();
          const nextNode = bundle.nodes[nodeIndex + 1];
          const hasPreparedSupplementCover =
            (nextNode?.kind === 'prose' &&
              /^\s*Supplemental Information for\b/i.test(nextNode.markdown)) ||
            (nextNode?.kind === 'heading' &&
              /^\s*Supplemental Information for\b/i.test(nextNode.text));

          if (includeSupplementCover && !hasPreparedSupplementCover) {
            const supplementTitle =
              bundle.metadata.supplementTitle || bundle.metadata.title;
            const supplementAuthors =
              bundle.metadata.supplementAuthors || bundle.metadata.authors;
            const supplementAffiliations =
              bundle.metadata.supplementAffiliations ||
              bundle.metadata.affiliations;
            blocks.push({
              type: 'paragraph',
              props: { textAlignment: 'center' },
              content: 'Supplemental Information for',
            });
            blocks.push({
              type: 'heading',
              props: { level: 1, textAlignment: 'center' },
              content: markInlineText(supplementTitle),
            });
            if (isNonEmptyString(supplementAuthors)) {
              blocks.push({
                type: 'paragraph',
                props: { textAlignment: 'center', textColor: 'author-line' },
                content: [
                  {
                    type: 'text',
                    text: formatManuscriptAuthorLine(
                      supplementAuthors,
                      supplementAffiliations,
                    ),
                    styles: { bold: true },
                  },
                ],
              });
            }
            if (isNonEmptyString(supplementAffiliations)) {
              const affiliationAlignment =
                bundle.style.affiliationAlignment === 'CENTER'
                  ? 'center'
                  : bundle.style.affiliationAlignment === 'RIGHT'
                    ? 'right'
                    : 'left';
              blocks.push(
                ...supplementAffiliations
                  .split(/\r?\n|[;,]\s*(?=\d+\s)/)
                  .map((affiliation) => affiliation.trim())
                  .filter((affiliation) => affiliation.length > 0)
                  .map((affiliation) =>
                    affiliationParagraph(
                      affiliation,
                      affiliationAlignment,
                      bundle.style.affiliationNumberStyle !== 'BASELINE',
                    ),
                  ),
              );
            }
            pushPageBreakUnlessPresent();
          }
          preparedSupplementCoverNeedsTrailingPageBreak =
            includeSupplementCover && hasPreparedSupplementCover;
          if (includeSupplementCover || hasPreparedSupplementCover) break;
        }
        if (
          breaksAfterAbstract &&
          abstractSeen &&
          !/^(abstract|keywords)$/i.test(node.text.trim()) &&
          !bodyPageStarted
        ) {
          blocks.push(pageBreakBlock());
          bodyPageStarted = true;
        }
        currentSectionIsAbstract = /^abstract$/i.test(node.text.trim());
        if (currentSectionIsAbstract) abstractSeen = true;
        blocks.push({
          type: 'heading',
          props: { level: node.level },
          content: markInlineText(
            numberer.heading(node.text, node.level, node.numbering),
          ),
        });
        break;
      case 'prose':
        blocks.push(
          ...proseToBlocks(
            editor,
            numberer.headingsIn(node.markdown),
            bodyAlignment,
            currentSectionIsAbstract,
          ),
        );
        if (preparedSupplementCoverNeedsTrailingPageBreak) {
          pushPageBreakUnlessPresent();
          preparedSupplementCoverNeedsTrailingPageBreak = false;
        }
        break;
      case 'figure':
        const isolateFigureOnPage =
          figurePageLayout === 'ONE_PER_PAGE' ||
          (figurePageLayout === 'SUPPLEMENT_ONE_PER_PAGE' &&
            node.figure.placement === 'SUPPLEMENT');
        if (isolateFigureOnPage) pushPageBreakUnlessPresent();
        blocks.push(
          ...figureToBlocks(
            node.figure,
            bundle.style.figureCaptionPosition ?? 'BELOW',
          ),
        );
        if (isolateFigureOnPage && nodeIndex < bundle.nodes.length - 1) {
          pushPageBreakUnlessPresent();
        }
        break;
      case 'table':
        blocks.push(
          ...tableToBlocks(
            node.figure,
            bundle.style.tableCaptionPosition ?? 'ABOVE',
          ),
        );
        break;
      case 'equation':
        blocks.push(...equationToBlocks(node.figure));
        break;
      case 'bibliography':
        for (const entry of node.entries) {
          blocks.push({
            type: 'paragraph',
            content:
              entry.html !== undefined
                ? bibliographyHtmlToInlineRuns(entry.html)
                : entry.text,
          });
        }
        break;
    }
  }
  return blocks;
};

// Create a headless editor and normalize the partial blocks into full blocks.
// Returns both so an exporter can read `editor.schema` for its mappings.
export const buildBlockNoteDocument = (bundle: ManuscriptBundle) => {
  const editor = createExportEditor();
  editor.replaceBlocks(editor.document, bundleToBlocks(editor, bundle));
  return { editor, blocks: editor.document };
};
