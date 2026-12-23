import { objectSpecFor } from './researchHistoryCompareFields';
import {
  JOURNAL_TEMPLATE_OBJECT_NAME,
  MANUSCRIPT_OBJECT_NAME,
} from './researchHistoryPaperRecords';
import {
  type ContentHash,
  type SavePoint,
  type SavePointKind,
} from './researchHistoryTypes';

export const SAVE_POINT_KIND_LABELS: Record<SavePointKind, string> = {
  MANUAL: 'Saved by you',
  BEFORE_IMPORT: 'Automatic, before an import',
  AFTER_IMPORT: 'Automatic, after an import',
  BEFORE_RESTORE: 'Automatic, before a restore',
  AFTER_RESTORE: 'Automatic, after a restore',
  EXPORT: 'Automatic, at an export',
  BEFORE_DATA_CHANGE: 'Automatic, before a change to data or parts',
};

const KEPT_AUTOMATIC_SAVE_POINTS = 10;

// The older automatic save points an author may drop to free space. What they
// saved by hand always stays, and so do the version the history goes on from
// and the most recent automatic ones. Expects the newest first.
export const listRemovableSavePoints = (
  savePoints: SavePoint[],
  headId: ContentHash | undefined,
): SavePoint[] =>
  savePoints
    .filter(({ kind }) => kind !== 'MANUAL')
    .slice(KEPT_AUTOMATIC_SAVE_POINTS)
    .filter(({ id }) => id !== headId);

const describeCount = (objectName: string, count: number): string => {
  if (objectName === MANUSCRIPT_OBJECT_NAME) return 'paper details';
  if (objectName === JOURNAL_TEMPLATE_OBJECT_NAME) return 'journal format';
  const spec = objectSpecFor(objectName);
  // “Manuscript section” says no more than “section” inside a paper.
  const label = (count === 1 ? spec?.labelSingular : spec?.labelPlural) ?? '';
  return `${count} ${label.toLowerCase().replace(/^manuscript /, '')}`;
};

// What a save point changed, from its manifest alone: nothing is read or
// compared, so a long list stays quick.
export const summarizeSavePoint = (
  savePoint: SavePoint,
  previous: SavePoint | undefined,
): string => {
  const counts = Object.keys({
    ...previous?.records,
    ...savePoint.records,
  }).flatMap((objectName) => {
    const before = previous?.records[objectName] ?? {};
    const after = savePoint.records[objectName] ?? {};
    const changed = Object.keys({ ...before, ...after }).filter(
      (id) => before[id] !== after[id],
    ).length;
    return changed === 0 ? [] : [describeCount(objectName, changed)];
  });
  if (previous === undefined) return `First save point: ${counts.join(', ')}`;
  return counts.length === 0
    ? 'Same as the save point before it'
    : `Changed: ${counts.join(', ')}`;
};
