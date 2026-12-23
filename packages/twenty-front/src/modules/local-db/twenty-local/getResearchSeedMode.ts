import { getBridgeRelativePathname } from '@/local-db/twenty-local/getBridgeRelativePathname';

export type ResearchSeedMode = 'demo' | 'blank';

const RESEARCH_SEED_MODE_STORAGE_KEY = 'researcher-workspace-choice';

// Until the demo had a database of its own, this key said to load the samples
// into the workspace. Someone who comes back with it set has their records in
// the workspace, so it is dropped rather than followed into the new demo.
const FORMER_STORAGE_KEY = 'research-seed-mode';

const WORKSPACE_ENTRY_PATHS = ['/', '/welcome', '/localdb'];

// Drop the persisted demo choice, so the next boot opens the workspace.
export const clearResearchSeedMode = (): void => {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(RESEARCH_SEED_MODE_STORAGE_KEY);
  window.sessionStorage.removeItem(FORMER_STORAGE_KEY);
};

const isDemoAddress = (): boolean => {
  const pathname = getBridgeRelativePathname();

  return (
    pathname === '/demo' ||
    pathname.startsWith('/demo/') ||
    new URLSearchParams(window.location.search).get('demo') === '1'
  );
};

// Decides which of the two local workspaces this tab works in: the person's
// own (`blank`, the default) or the demo with its sample records. Visiting
// `/demo` (or `?demo=1`) chooses the demo, and the choice is kept for the tab
// because React Router rewrites the address soon after.
export const getResearchSeedMode = (): ResearchSeedMode => {
  if (typeof window === 'undefined') {
    return 'blank';
  }

  if (isDemoAddress()) {
    window.sessionStorage.setItem(RESEARCH_SEED_MODE_STORAGE_KEY, 'demo');
    return 'demo';
  }

  return window.sessionStorage.getItem(RESEARCH_SEED_MODE_STORAGE_KEY) ===
    'demo'
    ? 'demo'
    : 'blank';
};

// Call once per page load, before the databases open. Opening the bare address
// leaves the demo, so a person who types it always gets their own workspace.
export const settleResearchSeedMode = (): ResearchSeedMode => {
  if (
    typeof window !== 'undefined' &&
    !isDemoAddress() &&
    WORKSPACE_ENTRY_PATHS.includes(getBridgeRelativePathname())
  ) {
    clearResearchSeedMode();
  }

  return getResearchSeedMode();
};
