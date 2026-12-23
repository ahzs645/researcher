import { useMemo } from 'react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { createChartStyleStore } from '@/local-db/research/manuscript/chartStyleStore';

// One store for as long as the chart is open, which GraphKit asks for.
export const useChartStyleStore = () =>
  useMemo(() => createChartStyleStore(getBridgeDataSource().db), []);
