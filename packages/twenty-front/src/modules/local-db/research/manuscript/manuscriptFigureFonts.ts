import { type PdfFonts } from '@ahzs645/graph-kit/report-export';

import boldUrl from '@/local-db/research/fonts/liberation-sans/LiberationSans-Bold.ttf?url';
import italicUrl from '@/local-db/research/fonts/liberation-sans/LiberationSans-Italic.ttf?url';
import regularUrl from '@/local-db/research/fonts/liberation-sans/LiberationSans-Regular.ttf?url';

// Fonts for vector PDFs of charts. Journals refuse a PDF whose fonts are not
// inside it. Liberation Sans has the widths of Arial, which charts are laid out
// with, and its licence (SIL OFL, next to the files) allows embedding. The
// files are fetched with the first PDF, never with the page.

const readFont = async (url: string): Promise<Uint8Array> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the fonts for the PDF.');
  return new Uint8Array(await response.arrayBuffer());
};

let loading: Promise<PdfFonts> | null = null;

export const loadFigureFonts = (): Promise<PdfFonts> => {
  loading ??= Promise.all([regularUrl, boldUrl, italicUrl].map(readFont))
    .then(([regular, bold, italic]) => ({ regular, bold, italic }))
    .catch((error: unknown) => {
      // The next PDF tries again.
      loading = null;
      throw error;
    });
  return loading;
};
