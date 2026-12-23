import { themeCssVariables } from 'twenty-ui/theme-constants';

const { color } = themeCssVariables;

// Twenty's greys and signal colours are too faint for small text and for the
// edges of controls. Inside a research screen each of these theme variables
// points to a stronger step of the same scale, in light and in dark.
export const RESEARCH_SURFACE_COLORS = {
  '--t-font-color-tertiary': color.gray11,
  '--t-font-color-light': color.gray11,
  '--t-font-color-extra-light': color.gray9,
  '--t-font-color-danger': color.red11,
  '--t-color-red': color.red11,
  '--t-color-orange': `color-mix(in srgb, ${color.orange11} 80%, ${color.orange12})`,
  '--t-color-green': `color-mix(in srgb, ${color.green11} 80%, ${color.green12})`,
  '--t-color-turquoise': `color-mix(in srgb, ${color.turquoise11} 80%, ${color.turquoise12})`,
  '--t-color-purple': color.purple11,
  '--t-tag-text-green': color.green12,
  '--t-border-color-danger': color.red11,
  '--t-border-color-strong': color.gray10,
  '--t-border-color-medium': color.gray10,
  '--t-border-color-light': color.gray6,
} as const;

// Blue stays as it is for filled buttons, whose text is white. As text, and
// for the focus ring, it needs the step that is readable on the page.
export const RESEARCH_LINK_COLOR = color.blue11;
