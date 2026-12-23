import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

// The asset that was open, so it is still open after a look at another tab.
export const expandedFigureIdState = createAtomState<string | null>({
  key: 'manuscriptExpandedFigureIdState',
  defaultValue: null,
  useSessionStorage: true,
});
