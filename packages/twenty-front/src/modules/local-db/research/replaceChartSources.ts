import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';

export type ChartSourceChange = { id: string; before: string; after: string };

export class ChartChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChartChangedError';
  }
}

// Stores new drawings for several charts, all or none. A chart that is no
// longer what the page showed is not overwritten. Turn `before` and `after`
// around to undo it. Answers with the ids of the changed figures.
export const replaceChartSources = (
  database: Dexie,
  changes: ChartSourceChange[],
): Promise<string[]> => {
  const table = database.table<DataSourceRecord, string>('figure');

  return database.transaction('rw', table, async () => {
    const updatedAt = new Date().toISOString();
    const changed = changes.filter(({ before, after }) => before !== after);
    for (const { id, before, after } of changed) {
      const figure = await table.get(id);
      if (
        figure === undefined ||
        !isLiveRecord(figure) ||
        figure.diagramSource !== before
      ) {
        throw new ChartChangedError(
          'One of the charts was changed in the meantime, so no chart was changed.',
        );
      }
      await table.put({ ...figure, diagramSource: after, updatedAt });
    }
    return changed.map(({ id }) => id);
  });
};
