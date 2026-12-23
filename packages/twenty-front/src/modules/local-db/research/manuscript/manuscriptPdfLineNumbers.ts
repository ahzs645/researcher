import { Text, View } from '@react-pdf/renderer';
import { createElement, type ReactElement } from 'react';

import { PAGE_MARGIN_POINTS } from './manuscriptPageMetrics';

// Line numbers down the left margin of a PDF, for reviewers.
//
// react-pdf has no such feature and a line does not exist until the page is
// laid out, so the document is laid out twice: once to learn where each line
// landed, and once more with the numbers drawn at those heights. The numbers
// are absolutely positioned, so the second layout is the same as the first.

// Marks an element whose lines are not counted, or which counts as one line,
// as Word does for table rows and equations.
export const LINE_NUMBERS_SKIP = { lineNumbers: 'skip' };
export const LINE_NUMBERS_SINGLE = { lineNumbers: 'single' };

const FONT_SIZE = 7;
// Tinos and Inter both draw a line's letters this far above its baseline.
const ASCENT = 0.9;
const GAP = 12;

type LayoutNode = {
  type?: string;
  box?: { top?: number; height?: number };
  props?: { fixed?: boolean; lineNumbers?: string };
  lines?: {
    ascent?: number;
    box?: { y?: number; height?: number };
    string?: string;
  }[];
  children?: LayoutNode[];
};

export type PdfLayout = { children?: LayoutNode[] };

type PrintedLine = { baseline: number; text: string };

const textIn = (node: LayoutNode): string =>
  [
    ...(node.lines ?? []).map((line) => line.string ?? ''),
    ...(node.children ?? []).map(textIn),
  ].join(' ');

const linesIn = (node: LayoutNode, offset: number): PrintedLine[] => {
  if (node.props?.fixed === true || node.props?.lineNumbers === 'skip') {
    return [];
  }
  const top = offset + (node.box?.top ?? 0);
  if (node.props?.lineNumbers === 'single') {
    return [
      {
        baseline: top + (node.box?.height ?? 0) / 2 + FONT_SIZE / 3,
        text: textIn(node),
      },
    ];
  }
  if (node.type === 'TEXT') {
    const lines = node.lines ?? [];
    // A paragraph continued from the page before keeps the heights it was
    // measured at, so they count from its first line here.
    const first = lines[0]?.box?.y ?? 0;
    return lines
      .filter((line) => (line.string ?? '').trim().length > 0)
      .map((line) => ({
        baseline: top + (line.box?.y ?? 0) - first + (line.ascent ?? 0),
        text: line.string ?? '',
      }));
  }
  return (node.children ?? []).flatMap((child) => linesIn(child, top));
};

// Every counted line, page by page.
export const pdfPrintedLines = (layout: PdfLayout): PrintedLine[][] =>
  (layout.children ?? []).map((page) => {
    const lines: PrintedLine[] = [];
    let previous = Number.NEGATIVE_INFINITY;
    for (const line of (page.children ?? [])
      .flatMap((child) => linesIn(child, 0))
      .sort((first, second) => first.baseline - second.baseline)) {
      const last = lines.at(-1);
      // A list item's bullet and its text are two elements on one line.
      if (last !== undefined && line.baseline - previous <= 2) {
        last.text = `${last.text} ${line.text}`;
      } else {
        lines.push({ ...line });
      }
      previous = line.baseline;
    }
    return lines;
  });

export const pdfLineBaselines = (layout: PdfLayout): number[][] =>
  pdfPrintedLines(layout).map((lines) => lines.map(({ baseline }) => baseline));

export const createPdfLineNumbers = (
  baselinesByPage: number[][],
  fontFamily: string[],
): ReactElement => {
  const firstNumbers = baselinesByPage.map((_, page) =>
    baselinesByPage
      .slice(0, page)
      .reduce((total, baselines) => total + baselines.length, 1),
  );
  return createElement(View, {
    key: 'line-numbers',
    fixed: true,
    style: { left: 0, position: 'absolute', top: 0 },
    render: ({ pageNumber }: { pageNumber: number }) =>
      (baselinesByPage[pageNumber - 1] ?? []).map((baseline, index) =>
        createElement(
          Text,
          {
            key: index,
            style: {
              fontFamily,
              fontSize: FONT_SIZE,
              left: 0,
              lineHeight: 1.2,
              position: 'absolute',
              textAlign: 'right',
              top: baseline - FONT_SIZE * ASCENT,
              width: PAGE_MARGIN_POINTS - GAP,
            },
          },
          String(firstNumbers[pageNumber - 1] + index),
        ),
      ),
  } as never);
};
