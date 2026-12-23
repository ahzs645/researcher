import { Font } from '@react-pdf/renderer';

// The Times that goes into a PDF. See pdf-fonts/README.md for why it is Tinos
// and not PDF's own Times-Roman.
const FAMILY = 'Tinos';

const FACES: readonly FontFace[] = [
  {
    load: () => import('./pdf-fonts/Tinos-Regular.ttf?url'),
    fontStyle: 'normal',
    fontWeight: 400,
  },
  {
    load: () => import('./pdf-fonts/Tinos-Italic.ttf?url'),
    fontStyle: 'italic',
    fontWeight: 400,
  },
  {
    load: () => import('./pdf-fonts/Tinos-Bold.ttf?url'),
    fontStyle: 'normal',
    fontWeight: 700,
  },
  {
    load: () => import('./pdf-fonts/Tinos-BoldItalic.ttf?url'),
    fontStyle: 'italic',
    fontWeight: 700,
  },
];

const toDataUrl = (font: ArrayBuffer): string => {
  let binary = '';
  for (const byte of new Uint8Array(font)) binary += String.fromCharCode(byte);
  return `data:font/ttf;base64,${btoa(binary)}`;
};

type FontFace = {
  load: () => Promise<{ default: string }>;
  fontStyle: 'normal' | 'italic';
  fontWeight: number;
};

const registrations = new Map<string, Promise<string>>();

const registerFamily = async (
  family: string,
  faces: readonly FontFace[],
): Promise<string> => {
  const fonts = await Promise.all(
    faces.map(async ({ load, fontStyle, fontWeight }) => {
      const response = await fetch((await load()).default);
      if (!response.ok) throw new Error(`Font not available: ${family}`);
      return {
        src: toDataUrl(await response.arrayBuffer()),
        fontStyle,
        fontWeight,
      };
    }),
  );
  Font.register({ family, fonts });
  return family;
};

// The family's name once it is ready to draw with, or nothing when its files
// cannot be fetched: a paper is still exported without them.
const availableFamily = async (
  family: string,
  faces: readonly FontFace[],
): Promise<string[]> => {
  const registration =
    registrations.get(family) ?? registerFamily(family, faces);
  registrations.set(family, registration);
  try {
    return [await registration];
  } catch {
    registrations.delete(family);
    return [];
  }
};

// Operators such as ∝ and ⟨ that neither text font has. KaTeX draws the
// equations on the web with the same shapes.
const SYMBOL_FACES: readonly FontFace[] = (
  ['normal', 'italic'] as const
).flatMap((fontStyle) =>
  [400, 700].map((fontWeight) => ({
    load: () => import('katex/dist/fonts/KaTeX_Main-Regular.ttf?url'),
    fontStyle,
    fontWeight,
  })),
);

// react-pdf substitutes per glyph along the stack: Tinos sets the words and
// Inter, which BlockNote embeds, draws most of what Tinos has no glyph for.
export const manuscriptPdfFontStack = async (
  fontFamily: string | null | undefined,
): Promise<string[]> => {
  const symbols = await availableFamily('KaTeX_Main', SYMBOL_FACES);
  if (!/times/i.test(fontFamily ?? '')) return ['Inter', ...symbols];
  const times = await availableFamily(FAMILY, FACES);
  return [...(times.length > 0 ? times : ['Times-Roman']), 'Inter', ...symbols];
};
