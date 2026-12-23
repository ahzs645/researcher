import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

// Which long lists were opened or closed, by the id of the list.
export const researchShownListsState = createAtomState<Record<string, boolean>>(
  {
    key: 'researchShownListsState',
    defaultValue: {},
    useSessionStorage: true,
  },
);
