import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

// The name on comments written here. Papers list authors, but not which of
// them sits at this computer.
export const commentAuthorNameState = createAtomState<string>({
  key: 'manuscriptCommentAuthorNameState',
  defaultValue: '',
  useLocalStorage: true,
  localStorageOptions: { getOnInit: true },
});
