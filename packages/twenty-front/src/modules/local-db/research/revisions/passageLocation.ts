import {
  pdfPrintedLines,
  type PdfLayout,
} from '@/local-db/research/manuscript/manuscriptPdfLineNumbers';

// Where a passage stands in the revised paper, by the numbers printed beside
// its lines.

export type PrintedPage = { page: number; firstLine: number; lines: string[] };

export type PassageLocation = {
  page: number;
  lastPage: number;
  line: number;
  lastLine: number;
  // The same words stand in more than one place; this is the first.
  isRepeated: boolean;
};

export const printedPages = (layout: PdfLayout): PrintedPage[] => {
  let firstLine = 1;
  return pdfPrintedLines(layout).map((lines, index) => {
    const page = {
      page: index + 1,
      firstLine,
      lines: lines.map(({ text }) => text),
    };
    firstLine += lines.length;
    return page;
  });
};

// Lines break in the middle of a sentence and sometimes of a word, and spaces
// differ, so only what is not a space is compared.
const withoutSpaces = (text: string): string =>
  text.normalize('NFKC').replace(/[\s\u00AD\u200B-\u200D\u2060]/g, '');

export const locatePassage = (
  passage: string,
  pages: PrintedPage[],
): PassageLocation | null => {
  const wanted = withoutSpaces(passage);
  if (wanted.length === 0) return null;
  const lines = pages.flatMap(({ page, firstLine, lines: texts }) =>
    texts.map((text, index) => ({
      page,
      number: firstLine + index,
      text: withoutSpaces(text),
    })),
  );
  const whole = lines.map(({ text }) => text).join('');
  const start = whole.indexOf(wanted);
  if (start === -1) return null;
  const lineAt = (position: number) => {
    let end = 0;
    return lines.find(({ text }) => {
      end += text.length;
      return position < end;
    });
  };
  const first = lineAt(start);
  const last = lineAt(start + wanted.length - 1);
  if (first === undefined || last === undefined) return null;
  return {
    page: first.page,
    lastPage: last.page,
    line: first.number,
    lastLine: last.number,
    isRepeated: whole.indexOf(wanted, start + 1) !== -1,
  };
};

export const describeLocation = ({
  page,
  lastPage,
  line,
  lastLine,
}: PassageLocation): string => {
  const pages =
    page === lastPage ? `Page ${page}` : `Pages ${page} to ${lastPage}`;
  return `${pages}, ${line === lastLine ? `line ${line}` : `lines ${line} to ${lastLine}`}`;
};
