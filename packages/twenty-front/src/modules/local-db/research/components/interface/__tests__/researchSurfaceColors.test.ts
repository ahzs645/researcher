import { readFileSync } from 'fs';
import { join } from 'path';

import {
  RESEARCH_LINK_COLOR,
  RESEARCH_SURFACE_COLORS,
} from '@/local-db/research/components/interface/researchSurfaceColors';

type Color = [number, number, number];

const readTheme = (theme: 'light' | 'dark') => {
  // The theme files a page loads, so a new shade in Twenty is noticed here.
  const css = readFileSync(
    join(
      __dirname,
      `../../../../../../../../twenty-ui/src/theme-constants/theme-${theme}.css`,
    ),
    'utf8',
  );
  const values = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/(--t-[\w-]+): ([^;]+);/g)) {
    values.set(name, value);
  }
  return values;
};

const readColor = (value: string, theme: Map<string, string>): Color => {
  const variable = /^var\((--[\w-]+)\)$/.exec(value);
  if (variable !== null) return readColor(theme.get(variable[1]) ?? '', theme);
  const mix =
    /^color-mix\(in srgb, (var\([^)]+\)) (\d+)%, (var\([^)]+\))\)$/.exec(value);
  if (mix !== null) {
    const first = readColor(mix[1], theme);
    const second = readColor(mix[3], theme);
    const share = Number(mix[2]) / 100;
    return first.map(
      (channel, index) => channel * share + second[index] * (1 - share),
    ) as Color;
  }
  const wide = /^color\(display-p3 ([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value);
  if (wide === null) throw new Error(`Cannot read the colour "${value}"`);
  return [Number(wide[1]), Number(wide[2]), Number(wide[3])];
};

const luminance = (color: Color) => {
  const [red, green, blue] = color.map((channel) =>
    channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4),
  );
  return 0.22897 * red + 0.69174 * green + 0.07929 * blue;
};

const contrast = (first: Color, second: Color) => {
  const [dark, light] = [luminance(first), luminance(second)].sort(
    (one, other) => one - other,
  );
  return (light + 0.05) / (dark + 0.05);
};

const TEXT_COLORS = [
  ['main text', 'var(--t-font-color-primary)'],
  ['second text', 'var(--t-font-color-secondary)'],
  ['hint', RESEARCH_SURFACE_COLORS['--t-font-color-tertiary']],
  ['faint text', RESEARCH_SURFACE_COLORS['--t-font-color-light']],
  ['error', RESEARCH_SURFACE_COLORS['--t-font-color-danger']],
  ['red', RESEARCH_SURFACE_COLORS['--t-color-red']],
  ['orange', RESEARCH_SURFACE_COLORS['--t-color-orange']],
  ['green', RESEARCH_SURFACE_COLORS['--t-color-green']],
  ['turquoise', RESEARCH_SURFACE_COLORS['--t-color-turquoise']],
  ['purple', RESEARCH_SURFACE_COLORS['--t-color-purple']],
  ['link', RESEARCH_LINK_COLOR],
];

const EDGE_COLORS = [
  ['edge of a control', RESEARCH_SURFACE_COLORS['--t-border-color-medium']],
  ['strong edge', RESEARCH_SURFACE_COLORS['--t-border-color-strong']],
  [
    'edge of a delete button',
    RESEARCH_SURFACE_COLORS['--t-border-color-danger'],
  ],
  ['focus ring', RESEARCH_LINK_COLOR],
];

const BACKGROUNDS = ['primary', 'secondary', 'tertiary'];

describe.each(['light', 'dark'] as const)('research colours, %s', (name) => {
  const theme = readTheme(name);
  const background = (step: string) =>
    readColor(`var(--t-background-${step})`, theme);

  it.each(TEXT_COLORS)('%s is readable on every background', (_label, text) => {
    for (const step of BACKGROUNDS) {
      expect(
        contrast(readColor(text, theme), background(step)),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(EDGE_COLORS)('%s can be seen on every background', (_label, edge) => {
    for (const step of BACKGROUNDS) {
      expect(
        contrast(readColor(edge, theme), background(step)),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the word on a green label readable', () => {
    expect(
      contrast(
        readColor(RESEARCH_SURFACE_COLORS['--t-tag-text-green'], theme),
        readColor('var(--t-tag-background-green)', theme),
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps white readable on a filled blue button', () => {
    expect(
      contrast([1, 1, 1], readColor('var(--t-color-blue)', theme)),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
