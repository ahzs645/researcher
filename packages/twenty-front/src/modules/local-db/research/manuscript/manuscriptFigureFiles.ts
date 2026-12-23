import { type NumberedFigure } from './manuscriptTypes';

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/tiff': 'tif',
  'image/webp': 'webp',
};

export const imageFileExtension = (mimeType: string): string =>
  EXTENSION_BY_MIME_TYPE[mimeType.toLowerCase()] ?? 'bin';

// Named by the number a reader sees, which is what journals ask for. The JATS
// article links to these files, so both read the name from here.
export const manuscriptFigureFilePath = (
  figure: Pick<NumberedFigure, 'label'>,
  mimeType: string,
): string =>
  `figures/${figure.label.replace(/[^a-z0-9]+/gi, '-')}.${imageFileExtension(mimeType)}`;
