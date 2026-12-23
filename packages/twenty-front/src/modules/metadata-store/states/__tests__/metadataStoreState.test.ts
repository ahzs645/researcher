import { createStore } from 'jotai';

import { metadataStoreState } from '@/metadata-store/states/metadataStoreState';

describe('metadataStoreState', () => {
  it('keeps its objects while another tab starts and clears its own', () => {
    const store = createStore();
    const atom = metadataStoreState.atomFamily('objectMetadataItems');
    store.sub(atom, () => undefined);
    store.set(atom, {
      current: [{ id: 'object' }],
      draft: [],
      status: 'up-to-date',
    });

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'metadataStoreState__objectMetadataItems',
        newValue: JSON.stringify({ current: [], draft: [], status: 'empty' }),
        storageArea: localStorage,
      }),
    );

    expect(store.get(atom).current).toEqual([{ id: 'object' }]);
  });
});
