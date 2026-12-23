import { type ResearchSeedMode } from '@/local-db/twenty-local/getResearchSeedMode';

export type BridgeDatabaseNames = { records: string; system: string };

// The demo has databases of its own, so opening it can never clear a person's
// workspace or mix with it. The workspace keeps its original names: anyone who
// opened the demo before the two were separated still finds everything there.
const DATABASE_NAMES: Record<ResearchSeedMode, BridgeDatabaseNames> = {
  blank: {
    records: 'twenty-bridge-data-source',
    system: 'twenty-bridge-system-data-source',
  },
  demo: {
    records: 'twenty-bridge-demo-data-source',
    system: 'twenty-bridge-demo-system-data-source',
  },
};

export const getBridgeDatabaseNames = (
  mode: ResearchSeedMode,
): BridgeDatabaseNames => DATABASE_NAMES[mode];
