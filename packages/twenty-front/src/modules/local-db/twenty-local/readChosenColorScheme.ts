import { persistedColorSchemeState } from '@/ui/theme/states/persistedColorSchemeState';
import { type ColorScheme } from '@/workspace-member/types/WorkspaceMember';

const COLOR_SCHEMES: ColorScheme[] = ['Light', 'Dark', 'System'];

// What the reader chose the last time, which the theme keeps in this browser.
export const readChosenColorScheme = (): ColorScheme | undefined => {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(persistedColorSchemeState.key) ?? 'null',
    );
    return COLOR_SCHEMES.find((colorScheme) => colorScheme === stored);
  } catch {
    return undefined;
  }
};
