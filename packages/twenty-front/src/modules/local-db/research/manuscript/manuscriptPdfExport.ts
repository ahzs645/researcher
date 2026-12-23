import {
  PDFExporter,
  pdfDefaultSchemaMappings,
} from '@blocknote/xl-pdf-exporter';
import { pdf, Text, View } from '@react-pdf/renderer';
import {
  cloneElement,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';

import { slugifyTitle, type ManuscriptBundle } from './manuscriptAssembly';
import {
  buildBlockNoteDocument,
  EQUATION_LABEL_SEPARATOR,
} from './manuscriptBlocks';
import { prepareManuscriptBundleWithCsl } from './manuscriptCslIntegration';
import { withCitationFormattingReport } from './manuscriptExportProvenance';
import { prepareManuscriptDiagramImages } from './manuscriptDiagram';
import { fitManuscriptFigureImages } from './manuscriptFigureFit';
import { type ExportFile, type ManuscriptExporter } from './manuscriptExport';
import { isImageDataUrl } from './manuscriptImages';
import {
  A4_HEIGHT_POINTS,
  PAGE_MARGIN_POINTS,
  PRINTABLE_WIDTH_POINTS,
  PX_TO_POINTS,
} from './manuscriptPageMetrics';
import { manuscriptPdfFontStack } from './manuscriptPdfFonts';
import {
  framePdfRevision,
  PDF_REVISION_FRAME_POINTS,
  PDF_REVISION_STYLES,
} from './manuscriptPdfRevision';
import {
  hasRevisionMarks,
  revisionSegments,
  type RevisionKind,
} from './manuscriptRevisionMarks';
import {
  createPdfLineNumbers,
  pdfLineBaselines,
  type PdfLayout,
} from './manuscriptPdfLineNumbers';
import {
  pointsToKeepAhead,
  withPointsAhead,
} from './manuscriptPdfKeepWithNext';
import { createManuscriptPdfTableMapping } from './manuscriptPdfTable';
import { resolveManuscriptTableStyle } from './manuscriptTableStyleOptions';
import {
  hasInlineMarkup,
  latexToInlineRuns,
  manuscriptInlineSegments,
  raiseUnicodeExponents,
  type InlineMathRun,
} from './manuscriptInlineMath';

// PDF export from the *same* BlockNote block model the DOCX exporter builds —
// BlockNote's PDF exporter renders blocks to a react-pdf document, which
// react-pdf then turns into a PDF Blob. No DOCX round-trip and no LaTeX/Typst
// toolchain. Fully client-side: figures embed and tables render as real tables,
// identical to the Word output.

// react-pdf hyphenates, and its hyphen appears wherever a line ends between two
// styles: "Mm" and its raised "-1" would come apart as "Mm-" and "-1". Its line
// breaker never breaks at a penalty this high. Narrow table cells still do.
const NO_HYPHENS = { hyphenationPenalty: 10_000 };

export type ManuscriptPrint = ReturnType<typeof buildBlockNoteDocument> & {
  bundle: ManuscriptBundle;
};

// Everything the PDF draws, before it is drawn: the citations written out, the
// diagrams made, the pictures at their printed size.
export const prepareManuscriptPrint = async (
  bundle: ManuscriptBundle,
): Promise<ManuscriptPrint> => {
  const prepared = await fitManuscriptFigureImages(
    await prepareManuscriptDiagramImages(
      await prepareManuscriptBundleWithCsl(bundle),
    ),
  );
  return { bundle: prepared, ...buildBlockNoteDocument(prepared) };
};

type ManuscriptPrintOptions = {
  // Pictures and equations that are new or gone, by block. Text carries its
  // own marks.
  revisionByBlockId?: ReadonlyMap<string, RevisionKind>;
  // Where each line landed. Called only when lines are numbered.
  onLayout?: (layout: PdfLayout) => void;
};

export const exportManuscriptToPdfBlob = async (
  bundle: ManuscriptBundle,
  options?: ManuscriptPrintOptions,
): Promise<Blob> =>
  exportManuscriptPrintToPdfBlob(await prepareManuscriptPrint(bundle), options);

export const exportManuscriptPrintToPdfBlob = async (
  { bundle, editor, blocks }: ManuscriptPrint,
  { revisionByBlockId, onLayout }: ManuscriptPrintOptions = {},
): Promise<Blob> => {
  const { renderManuscriptPdfEquation } = await import('./manuscriptPdfMath');
  const fontFamily = await manuscriptPdfFontStack(bundle.style.fontFamily);
  const bodyLineSpacing = Math.max(1, bundle.style.lineSpacing ?? 1.5);
  const abstractLineSpacing = Math.max(
    1,
    bundle.style.abstractLineSpacing ?? bodyLineSpacing,
  );
  type PdfTextElement = Awaited<
    ReturnType<(typeof pdfDefaultSchemaMappings.blockMapping)['paragraph']>
  >;
  // Equation paragraphs retain LaTeX until the SVG math renderer typesets it.
  const plainText = (content: unknown): string => {
    if (!Array.isArray(content)) return '';
    return content
      .map((inline) => {
        if (typeof inline !== 'object' || inline === null) return '';
        const record = inline as {
          type?: string;
          text?: string;
          content?: unknown;
        };
        if (record.type === 'text') return record.text ?? '';
        return plainText(record.content);
      })
      .join('');
  };
  const equationChildren = (block: {
    content?: unknown;
  }): { equation: string; label?: string } => {
    const [latex, label] = plainText(block.content).split(
      EQUATION_LABEL_SEPARATOR,
    );
    return {
      equation: latex ?? '',
      ...(label !== undefined && label.trim().length > 0
        ? { label: label.trim() }
        : {}),
    };
  };
  // Points of first-line indent, on body prose only — the abstract, captions
  // and the author block are all tagged paragraphs and stay flush.
  const firstLineIndent = Math.max(
    0,
    bundle.style.paragraphFirstLineIndent ?? 0,
  );
  const BLOCK_PARAGRAPH_TAGS = [
    'abstract-body',
    'affiliation-line',
    'author-line',
    'equation',
    'figure-caption',
    'table-caption',
    'title-line',
  ];
  // react-pdf takes the line indent from the first *fragment* of the paragraph,
  // and a paragraph built from inline runs has its own nested Text there — so
  // the indent has to ride on that run, not only on the paragraph around it.
  // …and a run can itself be a wrapper — a superscript-bearing word is a Text
  // of Texts — so the indent follows the first child all the way down.
  const indentFirstRun = (node: ReactNode): ReactNode => {
    if (!isValidElement(node)) return node;
    const element = node as ReactElement<{
      children?: ReactNode;
      style?: Record<string, unknown>;
    }>;
    const children = element.props.children;
    const runs = Array.isArray(children) ? children : [children];
    const style = { ...element.props.style, textIndent: firstLineIndent };
    return isValidElement(runs[0])
      ? cloneElement(
          element,
          { style },
          indentFirstRun(runs[0]),
          ...runs.slice(1),
        )
      : cloneElement(element, { style });
  };
  const withFirstLineIndent = (runs: ReactNode[]): ReactNode[] =>
    isValidElement(runs[0])
      ? [indentFirstRun(runs[0]), ...runs.slice(1)]
      : runs;
  // Raised, lowered and mathematical text, from the marks the block builder
  // leaves in a string. react-pdf cannot place a drawing inside a line of
  // text, so inline maths is set as slanted, raised and lowered runs.
  const markedRuns = (text: string, baseFontSize: number): ReactNode[] =>
    revisionSegments(text).flatMap(
      ({ kind, text: part }, position): ReactNode[] => {
        const runs = plainRuns(part, baseFontSize);
        return kind === null
          ? runs
          : [
              createElement(
                Text,
                {
                  key: `revision-${position}`,
                  style: PDF_REVISION_STYLES[kind],
                },
                ...runs,
              ),
            ];
      },
    );
  const plainRuns = (text: string, baseFontSize: number): ReactNode[] =>
    manuscriptInlineSegments(raiseUnicodeExponents(text))
      .flatMap((segment): Partial<InlineMathRun>[] =>
        segment.kind === 'math' ? latexToInlineRuns(segment.latex) : [segment],
      )
      .map((run, index) =>
        createElement(
          Text,
          {
            key: `run-${index}`,
            style: {
              ...(run.italic === true ? { fontStyle: 'italic' as const } : {}),
              ...(run.bold === true ? { fontWeight: 700 } : {}),
              ...(run.position === 'BASELINE'
                ? {}
                : {
                    fontSize: baseFontSize * 0.7,
                    verticalAlign:
                      run.position === 'SUPERSCRIPT' ? 'super' : 'sub',
                  }),
            },
          },
          run.text,
        ),
      );
  const bodyFontSize = bundle.style.bodyFontSize ?? 12;
  const figureCaptionStyle = {
    fontSize: Math.max(
      8,
      bundle.style.figureCaptionFontSize ?? bodyFontSize - 2,
    ),
    lineHeight: Math.max(1.2, bundle.style.figureCaptionLineSpacing ?? 1),
  };
  // BlockNote's image mapping prints the caption as one plain string, marks
  // and all, so the caption is set here.
  const imageMapping: (typeof pdfDefaultSchemaMappings.blockMapping)['image'] =
    async (block, exporter, ...rest) => {
      const { caption } = block.props;
      const revision = revisionByBlockId?.get(block.id);
      const { previewWidth } = block.props;
      const image = await pdfDefaultSchemaMappings.blockMapping.image(
        {
          ...block,
          props: {
            ...block.props,
            caption: '',
            previewWidth:
              revision === undefined || previewWidth === undefined
                ? previewWidth
                : previewWidth - PDF_REVISION_FRAME_POINTS / PX_TO_POINTS,
          },
        },
        exporter,
        ...rest,
      );
      if (caption.length === 0) {
        return framePdfRevision(image, revision) as PdfTextElement;
      }
      return createElement(
        View,
        { key: `figure${block.id}`, wrap: false },
        framePdfRevision(image, revision),
        createElement(
          Text,
          {
            ...NO_HYPHENS,
            style: {
              ...figureCaptionStyle,
              marginBottom: bundle.style.figureCaptionSpacingAfter ?? 6,
              marginTop: bundle.style.figureCaptionGap ?? 3,
              width: block.props.previewWidth
                ? block.props.previewWidth * PX_TO_POINTS
                : undefined,
            },
          },
          ...markedRuns(caption, figureCaptionStyle.fontSize),
        ),
      ) as unknown as PdfTextElement;
    };
  const paragraphMapping: (typeof pdfDefaultSchemaMappings.blockMapping)['paragraph'] =
    (block, exporter) => {
      const indent =
        firstLineIndent > 0 &&
        !BLOCK_PARAGRAPH_TAGS.includes(block.props.textColor);
      if (block.props.textColor === 'equation') {
        const { equation, label } = equationChildren(block);
        return framePdfRevision(
          renderManuscriptPdfEquation(
            equation,
            bodyFontSize,
            label === undefined ? undefined : markedRuns(label, bodyFontSize),
          ),
          revisionByBlockId?.get(block.id),
        ) as PdfTextElement;
      }
      const isFigureCaption = block.props.textColor === 'figure-caption';
      const isTableCaption = block.props.textColor === 'table-caption';
      const runs = isFigureCaption
        ? markedRuns(plainText(block.content), figureCaptionStyle.fontSize)
        : exporter.transformInlineContent(block.content);
      const children = indent ? withFirstLineIndent(runs) : runs;
      // The exporter declares ReactElement<Text> instead of TextProps. The
      // runtime component is correct; bridge the upstream generic mismatch.
      return createElement(Text, {
        key: `paragraph${block.id}`,
        ...NO_HYPHENS,
        style: {
          ...(isFigureCaption ? figureCaptionStyle : {}),
          lineHeight: isFigureCaption
            ? figureCaptionStyle.lineHeight
            : isTableCaption
              ? Math.max(1.2, bundle.style.tableLineSpacing ?? 1)
              : block.props.textColor === 'abstract-body'
                ? abstractLineSpacing
                : // A cover page is laid out by counting lines, so a title-page
                  // line is one line — not one line times the body's spacing.
                  block.props.textColor === 'title-line'
                  ? 1
                  : bodyLineSpacing,
          ...(indent ? { textIndent: firstLineIndent } : {}),
          textAlign:
            block.props.textAlignment === 'justify'
              ? 'justify'
              : block.props.textAlignment,
        },
        children,
      }) as unknown as PdfTextElement;
    };
  // BlockNote's own list item is a box holding a Text.
  const withoutHyphens = (listItem: unknown): PdfTextElement => {
    const item = listItem as ReactElement<{
      children: ReactElement<{ hyphenationPenalty?: number }>;
    }>;
    return cloneElement(
      item,
      {},
      cloneElement(item.props.children, NO_HYPHENS),
    ) as unknown as PdfTextElement;
  };
  const { bulletListItem, numberedListItem } =
    pdfDefaultSchemaMappings.blockMapping;
  const headingMapping: (typeof pdfDefaultSchemaMappings.blockMapping)['heading'] =
    (block, exporter) =>
      createElement(Text, {
        key: `heading${block.id}`,
        ...NO_HYPHENS,
        style: {
          fontSize:
            block.props.level === 1
              ? (bundle.style.titleFontSize ?? 16)
              : (bundle.style.headingFontSize ?? 12),
          fontWeight: 700,
          lineHeight: 1.25,
          textAlign:
            block.props.textAlignment === 'justify'
              ? 'justify'
              : block.props.textAlignment,
        },
        children: exporter.transformInlineContent(block.content),
      }) as unknown as PdfTextElement;
  // BlockNote's DOCX mapper reads a column width as CSS pixels and converts it
  // (×0.75 to points, ×20 to twips); its PDF mapper hands the same number to
  // react-pdf as points, so a full-width table came out a third too wide and
  // its last column wrapped on top of the first. Convert here, and clamp so a
  // table can never be wider than the page it is drawn on.
  const tableColumnWidths = (widths: (number | undefined)[]): number[] => {
    const resolved = widths.map((width) => width ?? 120);
    const total = resolved.reduce((sum, width) => sum + width, 0);
    const scale =
      total > 0
        ? Math.min(PX_TO_POINTS, PRINTABLE_WIDTH_POINTS / total)
        : PX_TO_POINTS;
    return resolved.map((width) => Math.floor(width * scale));
  };
  const firstTableGroups = new Map<string, number>();
  const tableMapping = createManuscriptPdfTableMapping({
    onFirstGroupHeight: (blockId, height) =>
      firstTableGroups.set(blockId, height),
    tableStyle: resolveManuscriptTableStyle(bundle.style.tableStyle),
    fontFamily,
    tableFontSize: Math.max(8, bundle.style.tableFontSize ?? bodyFontSize - 2),
    tableLineSpacing: Math.max(1, bundle.style.tableLineSpacing ?? 1),
    columnWidths: tableColumnWidths,
    renderText: markedRuns,
  }) as (typeof pdfDefaultSchemaMappings.blockMapping)['table'];
  const exporter = new PDFExporter(editor.schema, {
    ...pdfDefaultSchemaMappings,
    blockMapping: {
      ...pdfDefaultSchemaMappings.blockMapping,
      image: imageMapping,
      paragraph: paragraphMapping,
      heading: headingMapping,
      bulletListItem: (...args) => withoutHyphens(bulletListItem(...args)),
      numberedListItem: (...args) => withoutHyphens(numberedListItem(...args)),
      table: tableMapping,
    },
  });
  // BlockNote resolves every file through its hosted CORS proxy, data URLs
  // included — which sends the author's figures to a third party and fails
  // outright with no network. An embedded image is already here: read it.
  const resolveExternalFile = exporter.options.resolveFileUrl;
  exporter.options.resolveFileUrl = async (url) =>
    isImageDataUrl(url)
      ? (await fetch(url)).blob()
      : (resolveExternalFile?.(url) ?? url);
  // The importer marks a run like "PM2.5" or "mg/m3" with invisible sentinels
  // so every exporter can raise or lower it. Word reads them; react-pdf never
  // did, so the sentinels printed as stray glyphs. Split the run and let
  // react-pdf shift the pieces.
  const transformStyledText = exporter.transformStyledText.bind(exporter);
  exporter.transformStyledText = (styledText) => {
    if (
      !hasRevisionMarks(styledText.text) &&
      !hasInlineMarkup(raiseUnicodeExponents(styledText.text))
    ) {
      return transformStyledText(styledText);
    }
    const base = transformStyledText({ ...styledText, text: '' });
    return cloneElement(base, {}, ...markedRuns(styledText.text, bodyFontSize));
  };
  exporter.styles.page = {
    ...exporter.styles.page,
    paddingTop: PAGE_MARGIN_POINTS,
    paddingBottom: PAGE_MARGIN_POINTS,
    paddingHorizontal: PAGE_MARGIN_POINTS,
    fontFamily,
    fontSize: bodyFontSize,
    lineHeight: bodyLineSpacing,
    // BlockNote types this as a single family name; react-pdf has always taken
    // a stack, and the stack is what makes glyph substitution possible.
  } as unknown as (typeof exporter.styles)['page'];
  // Page numbers deliberately bypass BlockNote's `footer` option, which nests
  // the number inside its own fixed container. react-pdf re-renders a `render`
  // node on every page and resets its measured height first; nested one level
  // down, that height never comes back — the number silently draws nothing, and
  // on a long document the container's `bottom`-derived offset runs away to a
  // coordinate PDF cannot write ("unsupported number: -2.4e+22"). The number has
  // to be the fixed, absolutely positioned node itself, and anchored from the
  // top: `bottom` is resolved from the height that resolution just cleared.
  const document = await exporter.toReactPDFDocument(blocks, {});
  const page = document.props.children as ReactElement<{ children?: unknown }>;
  const pointsAhead = pointsToKeepAhead(blocks, {
    heading: (bundle.style.headingFontSize ?? 12) * 1.25 + 6,
    twoLines: bodyFontSize * bodyLineSpacing * 2 + 6,
    firstTableGroups,
  });
  const pageChildren = ([page.props.children].flat(2) as ReactNode[]).map(
    (child) => withPointsAhead(child, pointsAhead),
  );
  const withPageFurniture = (furniture: ReactNode[], props = {}) =>
    cloneElement(
      document,
      props,
      cloneElement(page, {}, ...pageChildren, ...furniture),
    );

  const footerFontSize = 10;
  const furniture: ReactNode[] =
    bundle.style.pageNumbering === true
      ? [
          createElement(Text, {
            key: 'page-number',
            fixed: true,
            render: ({ pageNumber }: { pageNumber: number }) =>
              String(pageNumber),
            style: {
              fontFamily,
              fontSize: footerFontSize,
              left: PAGE_MARGIN_POINTS,
              lineHeight: 1.2,
              position: 'absolute',
              right: PAGE_MARGIN_POINTS,
              textAlign: 'center',
              top: A4_HEIGHT_POINTS - 36 - Math.ceil(footerFontSize * 1.2),
            },
          }),
        ]
      : [];
  if (bundle.style.lineNumbering !== true) {
    return pdf(withPageFurniture(furniture)).toBlob();
  }

  let layout: PdfLayout = {};
  await pdf(
    withPageFurniture(furniture, {
      onRender: (result: { _INTERNAL__LAYOUT__DATA_?: PdfLayout }) => {
        layout = result._INTERNAL__LAYOUT__DATA_ ?? {};
      },
    }),
  ).toBlob();
  onLayout?.(layout);
  return pdf(
    withPageFurniture([
      ...furniture,
      createPdfLineNumbers(pdfLineBaselines(layout), fontFamily),
    ]),
  ).toBlob();
};

export const blocknotePdfExporter: ManuscriptExporter = {
  id: 'blocknote-pdf',
  label: 'PDF',
  formats: ['PDF'],
  offline: true,
  export: async (bundle): Promise<ExportFile[]> => {
    const prepared = await prepareManuscriptBundleWithCsl(bundle);
    return withCitationFormattingReport(prepared, [
      {
        filename: `${slugifyTitle(prepared.metadata.title)}.pdf`,
        mimeType: 'application/pdf',
        content: await exportManuscriptToPdfBlob(prepared),
      },
    ]);
  },
};
