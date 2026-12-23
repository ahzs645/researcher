import { createContext, useContext } from 'react';

import { type ManuscriptChart } from '@/local-db/research/manuscript/manuscriptChartLibrary';

// The paper's charts, for the chart editor to offer as panels of a grid. A
// context, because the editor sits deep inside forms that have no use for them.
const ManuscriptChartLibraryContext = createContext<ManuscriptChart[]>([]);

export const ManuscriptChartLibraryProvider =
  ManuscriptChartLibraryContext.Provider;

export const useManuscriptChartLibrary = () =>
  useContext(ManuscriptChartLibraryContext);
