import { objectSpecFor } from '@/local-db/research/history/researchHistoryCompareFields';
import { humanizeKey } from '@/local-db/research/history/researchHistoryValueDiff';
import { WorkspaceArchiveError } from '@/local-db/research/workspace-archive/workspaceArchiveFormat';
import {
  type WorkspaceImportResult,
  type WorkspaceImportReview,
} from '@/local-db/research/workspace-archive/workspaceImport';
import {
  type MergeEntry,
  type WorkspaceMergePlan,
} from '@/local-db/research/workspace-archive/workspaceMergePlan';

export const countOf = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

export const formatBackupTime = (at: string): string =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const KIND_LABELS: Record<string, string> = {
  manuscript: 'Paper details',
  manuscriptSection: 'Section',
  figure: 'Figure or table',
  journalTemplate: 'Journal format',
};

export const kindLabel = (objectName: string): string =>
  KIND_LABELS[objectName] ??
  objectSpecFor(objectName)?.labelSingular ??
  humanizeKey(objectName);

export type ImportSummaryRow = { label: string; count: number };

export const summarizePlan = ({
  plan,
  incoming,
}: Pick<WorkspaceImportReview, 'plan' | 'incoming'>): ImportSummaryRow[] => {
  // The ZIP of one paper says nothing about the rest of the workspace.
  const paperIds = new Set(incoming.records.get('manuscript')?.keys() ?? []);
  const entries =
    incoming.scope === 'WORKSPACE'
      ? plan.entries
      : plan.entries.filter(
          ({ theirs, manuscriptId }) =>
            theirs !== 'ABSENT' ||
            (manuscriptId !== undefined && paperIds.has(manuscriptId)),
        );
  const count = (isCounted: (entry: MergeEntry) => boolean) =>
    entries.filter(isCounted).length;
  return [
    {
      label: 'New',
      count: count(
        (entry) => entry.decision === 'ADD' && entry.theirs === 'LIVE',
      ),
    },
    {
      label: 'Deleted earlier, brought along as deleted',
      count: count(
        (entry) => entry.decision === 'ADD' && entry.theirs !== 'LIVE',
      ),
    },
    { label: 'Updated', count: count(({ decision }) => decision === 'UPDATE') },
    { label: 'Deleted', count: count(({ decision }) => decision === 'DELETE') },
    {
      label: 'For you to decide',
      count: count(({ decision }) => decision === 'ASK'),
    },
    {
      label: 'Only here, or changed only here: kept',
      count: count(({ decision }) => decision === 'KEEP'),
    },
    { label: 'The same', count: count(({ decision }) => decision === 'SAME') },
  ].filter((row) => row.count > 0);
};

export type ImportChangeGroup = { title: string; entries: MergeEntry[] };

// What will be written, paper by paper, then what belongs to no paper.
export const groupPlannedChanges = ({
  entries,
  paperTitles,
}: WorkspaceMergePlan): ImportChangeGroup[] => {
  const groups = new Map<string, MergeEntry[]>();
  for (const entry of entries) {
    if (!['ADD', 'UPDATE', 'DELETE'].includes(entry.decision)) continue;
    const key = entry.aboutManuscriptId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups]
    .sort(([first], [second]) => Number(first === '') - Number(second === ''))
    .map(([manuscriptId, groupEntries]) => ({
      title:
        manuscriptId === ''
          ? 'Not part of a paper'
          : (paperTitles.get(manuscriptId) ?? 'Untitled paper'),
      entries: groupEntries,
    }));
};

export const describeImportResult = (
  { added, updated, deleted, copied, historyError }: WorkspaceImportResult,
  sourceName: string,
): string => {
  const parts = [
    ...(added > 0 ? [`${added} added`] : []),
    ...(updated > 0 ? [`${updated} updated`] : []),
    ...(deleted > 0 ? [`${deleted} deleted`] : []),
    ...(copied > 0 ? [`${copied} kept twice`] : []),
  ];
  return [
    `Imported “${sourceName}”: ${parts.length > 0 ? parts.join(', ') : 'nothing was different'}.`,
    ...(historyError === undefined
      ? []
      : ['Its save points could not all be stored, so History is incomplete.']),
  ].join(' ');
};

export const describeWorkspaceError = (
  error: unknown,
  fallback: string,
): string =>
  error instanceof WorkspaceArchiveError ? error.message : fallback;
