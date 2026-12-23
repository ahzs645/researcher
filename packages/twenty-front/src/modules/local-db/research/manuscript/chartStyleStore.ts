import {
  type NamedLook,
  type StyleStore,
} from '@ahzs645/graph-kit/chart-style';
import { type Dexie } from 'dexie';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { describeSaveError } from '@/local-db/data-source/saveErrors';
import {
  announceWorkspaceChange,
  subscribeToWorkspaceChanges,
} from '@/local-db/data-source/workspaceChanges';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';

export const CHART_STYLE_OBJECT_NAME = 'chartStyle';

// One id in every workspace, so a merge of two workspaces compares the two
// lists of colours instead of keeping both.
const NAMES_ID = '7d0c6a52-4f0e-4c55-9a51-6f2f0c1b8e10';

type ChartStyleRecord = DataSourceRecord & {
  name?: string | null;
  kind?: 'STYLE' | 'NAMES' | null;
  content?: string | null;
};

// GraphKit says what is wrong with a damaged one, so it gets the text as it is.
const parse = (text: string | null | undefined): unknown => {
  try {
    return JSON.parse(text ?? '');
  } catch {
    return text;
  }
};

// GraphKit shows the message to the reader as it is.
const orExplain = async <TResult>(
  change: Promise<TResult>,
  fallback: string,
): Promise<TResult> => {
  try {
    return await change;
  } catch (error) {
    throw new Error(describeSaveError(error, fallback));
  }
};

// Chart styles and the colours of sites and methods, for every paper of this
// workspace. GraphKit checks everything it reads from here.
export const createChartStyleStore = (database: Dexie): StyleStore => {
  const table = database.table<ChartStyleRecord, string>(
    CHART_STYLE_OBJECT_NAME,
  );
  // Two charts can be open at once: the one being added, and one in the list.
  const announce = (id: string) =>
    announceWorkspaceChange(
      {
        databaseName: database.name,
        objectName: CHART_STYLE_OBJECT_NAME,
        recordIds: [id],
      },
      { isUnknownHere: true },
    );
  const put = async (
    id: string,
    kind: 'STYLE' | 'NAMES',
    name: string,
    value: unknown,
  ) => {
    await database.transaction('rw', table, async () => {
      const known = await table.get(id);
      const now = new Date().toISOString();
      await table.put({
        position: 0,
        createdAt: now,
        ...known,
        id,
        kind,
        name,
        content: JSON.stringify(value),
        updatedAt: now,
        deletedAt: null,
      });
    });
    announce(id);
    return id;
  };

  return {
    list: async () =>
      (
        await table
          .filter((record) => isLiveRecord(record) && record.kind === 'STYLE')
          .toArray()
      )
        .sort((first, second) =>
          String(first.name).localeCompare(String(second.name)),
        )
        .map(({ id, content }) => ({ id, style: parse(content) })),
    save: (style, id = crypto.randomUUID()) =>
      orExplain(
        put(id, 'STYLE', style.name, style),
        'The chart style could not be saved.',
      ),
    // Marked, not erased, so that a merge knows it was deleted here.
    remove: async (id) => {
      const now = new Date().toISOString();
      await orExplain(
        table.update(id, { deletedAt: now, updatedAt: now }),
        'The chart style could not be deleted.',
      );
      announce(id);
    },
    names: async () => {
      const record = await table.get(NAMES_ID);
      return record === undefined || !isLiveRecord(record)
        ? null
        : parse(record.content);
    },
    saveNames: async (names: readonly NamedLook[]) => {
      await orExplain(
        put(NAMES_ID, 'NAMES', 'Colours by name', names),
        'The colours could not be saved.',
      );
    },
    watch: (changed) =>
      subscribeToWorkspaceChanges(database.name, ({ objectName }) => {
        if (objectName === CHART_STYLE_OBJECT_NAME) changed();
      }),
  };
};
