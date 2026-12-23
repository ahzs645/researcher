import { SAVE_POINT_KIND_LABELS } from '@/local-db/research/history/researchHistorySummary';
import { type SavePoint } from '@/local-db/research/history/researchHistoryTypes';

export const formatSavePointTime = (createdAt: string): string =>
  new Date(createdAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

export const savePointName = (savePoint: SavePoint): string =>
  savePoint.message.length > 0
    ? savePoint.message
    : savePoint.kind === 'MANUAL'
      ? 'Save point without a note'
      : SAVE_POINT_KIND_LABELS[savePoint.kind];

// For the note of another save point. An automatic one is named by its time,
// or undoing a restore a few times would nest one note inside the next.
export const referToSavePoint = (savePoint: SavePoint): string =>
  savePoint.kind === 'MANUAL' && savePoint.message.length > 0
    ? `“${savePoint.message}”`
    : `the version of ${formatSavePointTime(savePoint.createdAt)}`;

export const describeSavePoint = (savePoint: SavePoint): string =>
  `“${savePointName(savePoint)}” (${formatSavePointTime(savePoint.createdAt)})`;
