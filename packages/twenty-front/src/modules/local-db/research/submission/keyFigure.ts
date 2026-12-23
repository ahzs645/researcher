import { KEY_FIGURE_MAXIMUM_PIXELS } from './packageDetails';

// The picture the journal shows beside the paper on its site, which draws it
// in 80 by 80 pixels and opens it at up to 600. Null for a file that is not a
// picture.
export const keyFigurePng = async (source: string): Promise<string | null> => {
  if (typeof document === 'undefined') return null;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('not a picture'));
      element.src = source;
    });
    const { naturalWidth, naturalHeight } = image;
    if (naturalWidth === 0 || naturalHeight === 0) return null;
    const scale = Math.min(
      1,
      KEY_FIGURE_MAXIMUM_PIXELS / Math.max(naturalWidth, naturalHeight),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(naturalWidth * scale);
    canvas.height = Math.round(naturalHeight * scale);
    const context = canvas.getContext('2d');
    if (context === null) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
};
