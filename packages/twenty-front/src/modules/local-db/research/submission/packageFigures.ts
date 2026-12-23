import { isNonEmptyString } from '@sniptt/guards';

import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { chartPrintFiles } from '@/local-db/research/manuscript/manuscriptChartFiles';
import {
  isGraphKitSource,
  rasterizeSvgToPngDataUrl,
} from '@/local-db/research/manuscript/manuscriptDiagram';
import { imageFileExtension } from '@/local-db/research/manuscript/manuscriptFigureFiles';
import {
  journalFigureWidths,
  printedWidthMm,
} from '@/local-db/research/manuscript/manuscriptFigureStyle';
import {
  type JournalStyle,
  type NumberedFigure,
} from '@/local-db/research/manuscript/manuscriptTypes';

import { type JournalPackageDefinition } from './journalPackageDefinition';

// The figures of the paper as the journal's files: f01, f02 and so on, in the
// order they are numbered, in one ZIP without folders.

export const MEGABYTE = 1_000_000;
export const MILLIMETRES_PER_INCH = 25.4;

export type PackageFigureFile = {
  figure: NumberedFigure;
  name: string;
  bytes: Uint8Array;
  // Why this format, when it is not the first choice.
  note?: string;
};

const isImageFigure = (figure: NumberedFigure): boolean =>
  figure.assetKind !== 'TABLE' && figure.assetKind !== 'EQUATION';

export const packageFigures = (bundle: ManuscriptBundle): NumberedFigure[] =>
  bundle.numberedFigures.filter(isImageFigure);

const panelKey = (figure: NumberedFigure): RegExpExecArray | null =>
  /^(.*\d)\s*\(?([a-z])\)?$/.exec(figure.number);

// f01 for the first figure. A journal that takes panels apart gets f01a and
// f01b for figures numbered 1a and 1b.
export const packageFigureNames = (
  figures: NumberedFigure[],
  definition: Pick<JournalPackageDefinition, 'figures'>,
): string[] => {
  const { filePrefix, splitPanels } = definition.figures;
  const digits = Math.max(2, String(figures.length).length);
  let count = 0;
  let lastNumber: string | undefined;
  return figures.map((figure) => {
    const panel = splitPanels ? panelKey(figure) : null;
    const number = panel?.[1] ?? figure.number;
    if (panel === null || number !== lastNumber) count += 1;
    lastNumber = panel === null ? undefined : number;
    return `${filePrefix}${String(count).padStart(digits, '0')}${panel?.[2] ?? ''}`;
  });
};

export const dataUrlBytes = (
  dataUrl: string,
): { bytes: Uint8Array; mimeType: string } | null => {
  const match = /^data:([^;,]+)[^,]*;base64,([\s\S]*)$/.exec(dataUrl);
  if (match === null) return null;
  const binary = atob(match[2]);
  return {
    mimeType: match[1].toLowerCase(),
    bytes: Uint8Array.from(binary, (character) => character.charCodeAt(0)),
  };
};

export type PixelSize = { width: number; height: number };

// The size of a PNG or JPEG, from its first bytes.
export const bitmapPixelSize = (bytes: Uint8Array): PixelSize | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const isFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isFrame) {
      return {
        height: view.getUint16(offset + 5),
        width: view.getUint16(offset + 7),
      };
    }
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
};

// How wide the figure is printed, as far as the paper says.
export const figurePrintWidthMm = (
  figure: NumberedFigure,
  style: JournalStyle,
): number | null => {
  if (isNonEmptyString(figure.imageSvg)) {
    const width = printedWidthMm(figure.imageSvg);
    if (width !== null) return width;
  }
  const widths = journalFigureWidths(style);
  return widths === null
    ? null
    : (widths.twoColumnsMm * Math.min(100, figure.widthPercent ?? 100)) / 100;
};

const canvasPng = async (dataUrl: string): Promise<Uint8Array | null> => {
  if (typeof document === 'undefined') return null;
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('The picture cannot be read.'));
    element.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return dataUrlBytes(canvas.toDataURL('image/png'))?.bytes ?? null;
};

const figureFile = async (
  figure: NumberedFigure,
  bundle: ManuscriptBundle,
  { limits, figures }: JournalPackageDefinition,
): Promise<Omit<PackageFigureFile, 'figure' | 'name'> & { type: string }> => {
  if (
    isNonEmptyString(figure.imageSvg) &&
    isGraphKitSource(figure.diagramSource ?? '')
  ) {
    const { pdf, png } = await chartPrintFiles(figure.imageSvg, bundle.style);
    const limit = (limits.figurePdfMegabytes ?? Infinity) * MEGABYTE;
    if (figures.acceptedTypes.includes('pdf') && pdf.length <= limit) {
      return { bytes: pdf, type: 'pdf' };
    }
    return {
      bytes: png,
      type: 'png',
      note: `Sent as PNG: the vector PDF is ${(pdf.length / MEGABYTE).toFixed(1)} MB, more than the journal takes.`,
    };
  }
  const stored = dataUrlBytes(figure.imageUrl ?? '');
  if (stored === null) {
    throw new Error(
      isNonEmptyString(figure.imageUrl)
        ? 'The picture is a link to a website. Upload the file itself.'
        : 'There is no picture yet.',
    );
  }
  const type = imageFileExtension(stored.mimeType);
  if (figures.acceptedTypes.includes(type))
    return { bytes: stored.bytes, type };
  const isVector = type === 'svg';
  const png = isVector
    ? dataUrlBytes(
        (await rasterizeSvgToPngDataUrl(
          new TextDecoder().decode(stored.bytes),
          4000,
        )) ?? '',
      )?.bytes
    : await canvasPng(figure.imageUrl ?? '');
  if (png === undefined || png === null) {
    throw new Error(`The journal does not take ${type.toUpperCase()} files.`);
  }
  return {
    bytes: png,
    type: 'png',
    note: `Changed from ${type.toUpperCase()}, which the journal does not take.`,
  };
};

export const createPackageFigureFiles = async (
  // With its diagrams drawn: prepareManuscriptDiagramImages.
  bundle: ManuscriptBundle,
  definition: JournalPackageDefinition,
): Promise<{
  files: PackageFigureFile[];
  failed: { figure: NumberedFigure; reason: string }[];
}> => {
  const figures = packageFigures(bundle);
  const names = packageFigureNames(figures, definition);
  const files: PackageFigureFile[] = [];
  const failed: { figure: NumberedFigure; reason: string }[] = [];
  for (const [index, figure] of figures.entries()) {
    try {
      const { type, ...file } = await figureFile(figure, bundle, definition);
      files.push({ figure, name: `${names[index]}.${type}`, ...file });
    } catch (error) {
      failed.push({
        figure,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { files, failed };
};
