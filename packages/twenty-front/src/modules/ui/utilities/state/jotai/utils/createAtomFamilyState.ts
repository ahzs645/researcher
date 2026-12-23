import { atom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';

import { type FamilyState } from '@/ui/utilities/state/jotai/types/FamilyState';

const createStorageOfOneTab = <ValueType>() => {
  const { subscribe: _subscribe, ...storage } = createJSONStorage<ValueType>(
    () => localStorage,
  );

  return storage;
};

export const createAtomFamilyState = <ValueType, FamilyKey>({
  key,
  defaultValue,
  useLocalStorage = false,
  localStorageOptions,
}: {
  key: string;
  defaultValue: ValueType;
  useLocalStorage?: boolean;
  localStorageOptions?: { getOnInit?: boolean; isSharedByTabs?: boolean };
}): FamilyState<ValueType, FamilyKey> => {
  const atomCache = new Map<
    string,
    ReturnType<FamilyState<ValueType, FamilyKey>['atomFamily']>
  >();

  const familyFunction = (
    familyKey: FamilyKey,
  ): ReturnType<FamilyState<ValueType, FamilyKey>['atomFamily']> => {
    const cacheKey =
      typeof familyKey === 'string' ? familyKey : JSON.stringify(familyKey);

    const existing = atomCache.get(cacheKey);

    if (existing !== undefined) {
      return existing;
    }

    const atomKey = `${key}__${cacheKey}`;
    const baseAtom = useLocalStorage
      ? atomWithStorage<ValueType>(
          atomKey,
          defaultValue,
          localStorageOptions?.isSharedByTabs === false
            ? createStorageOfOneTab<ValueType>()
            : undefined,
          localStorageOptions ?? undefined,
        )
      : atom(defaultValue);
    baseAtom.debugLabel = atomKey;
    atomCache.set(cacheKey, baseAtom);

    return baseAtom;
  };

  return Object.assign(familyFunction, {
    type: 'FamilyState' as const,
    key,
    atomFamily: familyFunction,
  });
};
