import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { readChosenColorScheme } from '@/local-db/twenty-local/readChosenColorScheme';
import { seedTwentyBridgeAuthState } from '@/local-db/twenty-local/seedTwentyBridgeAuthState';
import { persistedColorSchemeState } from '@/ui/theme/states/persistedColorSchemeState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';

const colorSchemeAfterStart = () => {
  seedTwentyBridgeAuthState();
  return jotaiStore.get(currentWorkspaceMemberState.atom)?.colorScheme;
};

describe('readChosenColorScheme', () => {
  afterEach(() => localStorage.clear());

  it.each(['Dark', 'System', 'Light'])(
    'starts again in the %s scheme that was chosen',
    (colorScheme) => {
      localStorage.setItem(
        persistedColorSchemeState.key,
        JSON.stringify(colorScheme),
      );
      expect(colorSchemeAfterStart()).toBe(colorScheme);
    },
  );

  it('starts light when nothing usable was kept', () => {
    expect(colorSchemeAfterStart()).toBe('Light');
    localStorage.setItem(persistedColorSchemeState.key, 'not JSON');
    expect(readChosenColorScheme()).toBeUndefined();
    localStorage.setItem(persistedColorSchemeState.key, '"Purple"');
    expect(readChosenColorScheme()).toBeUndefined();
  });
});
