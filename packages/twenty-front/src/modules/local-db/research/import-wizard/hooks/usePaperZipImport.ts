import { useCallback, useEffect, useState } from 'react';
import { type DataSourceRecord } from 'twenty-shared/data-source';

import { useManuscriptSaveStatus } from '@/local-db/research/components/composer/ManuscriptSaveStatusContext';
import { describeHistoryError } from '@/local-db/research/history/researchHistoryErrors';
import { isLiveRecord } from '@/local-db/research/history/researchHistoryPaperRecords';
import { buildManuscriptComposerPath } from '@/local-db/research/manuscriptComposerRoute';
import { type PaperPart } from '@/local-db/research/workspace-archive/paperZipFields';
import { matchPaperZip } from '@/local-db/research/workspace-archive/paperZipHistory';
import { buildIncomingPaper } from '@/local-db/research/workspace-archive/paperZipIncoming';
import {
  findPaperToUpdate,
  type LocalPaperParts,
  type PaperZipMatches,
} from '@/local-db/research/workspace-archive/paperZipMatch';
import {
  type PaperZip,
  readPaperZip,
} from '@/local-db/research/workspace-archive/paperZipRead';
import { getWorkspaceStores } from '@/local-db/research/workspace-archive/workspaceBackup';
import {
  applyWorkspaceImport,
  reviewWorkspaceImport,
  type WorkspaceImportReview,
} from '@/local-db/research/workspace-archive/workspaceImport';
import { type MergeChoice } from '@/local-db/research/workspace-archive/workspaceMergePlan';
import { byteSourceFromBlob } from '@/local-db/research/workspace-archive/workspaceZipReader';
import {
  describeImportResult,
  describeWorkspaceError,
} from '@/local-db/research/workspace-backup/utils/describeImport';
import { reopenWithNotice } from '@/local-db/research/workspace-backup/utils/importNotice';

export type PaperZipTargetChoice =
  | { kind: 'UPDATE'; manuscriptId: string }
  | { kind: 'NEW' }
  // Adds everything in the ZIP to the open paper, next to what it has.
  | { kind: 'PARTS' };

export type PaperOption = { id: string; title: string };

type Matching = { matches: PaperZipMatches; local: LocalPaperParts };

type UsePaperZipImportProps = {
  file: File;
  openManuscriptId: string;
  // The open paper is an empty one, made only to import into.
  isNewManuscript: boolean;
  registerCommitState: (isCommitting: boolean) => void;
};

const titleOf = ({ name }: DataSourceRecord): string =>
  typeof name === 'string' && name.trim().length > 0
    ? name
    : 'Untitled manuscript';

export const usePaperZipImport = ({
  file,
  openManuscriptId,
  isNewManuscript,
  registerCommitState,
}: UsePaperZipImportProps) => {
  const { flushPendingEdits } = useManuscriptSaveStatus();
  const [zip, setZip] = useState<PaperZip | null>(null);
  const [papers, setPapers] = useState<PaperOption[]>([]);
  const [target, setTarget] = useState<PaperZipTargetChoice | null>(null);
  const [matching, setMatching] = useState<Matching | null>(null);
  const [review, setReview] = useState<WorkspaceImportReview | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = useCallback(
    (reason: unknown) =>
      setError(
        describeWorkspaceError(
          reason,
          `Nothing was imported. ${describeHistoryError(reason)}`,
        ),
      ),
    [],
  );

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      // What was typed last has to be part of the comparison.
      await flushPendingEdits();
      const paperZip = await readPaperZip(byteSourceFromBlob(file));
      const stored: DataSourceRecord[] = await getWorkspaceStores()
        .database.table('manuscript')
        .toArray();
      const candidates = stored.filter(
        (paper) =>
          isLiveRecord(paper) &&
          !(isNewManuscript && paper.id === openManuscriptId),
      );
      if (!isMounted) return;
      const paperToUpdate = findPaperToUpdate(paperZip.manifest, candidates);
      setZip(paperZip);
      setPapers(
        candidates.map((paper) => ({ id: paper.id, title: titleOf(paper) })),
      );
      setTarget(
        paperToUpdate !== undefined
          ? { kind: 'UPDATE', manuscriptId: paperToUpdate }
          : { kind: isNewManuscript ? 'NEW' : 'PARTS' },
      );
    };
    load().catch((reason) => {
      if (isMounted) fail(reason);
    });
    return () => {
      isMounted = false;
    };
  }, [fail, file, flushPendingEdits, isNewManuscript, openManuscriptId]);

  useEffect(() => {
    if (zip === null || target?.kind !== 'UPDATE' || matching !== null) return;
    let isCurrent = true;
    const { database, history } = getWorkspaceStores();
    matchPaperZip({
      zip,
      manuscriptId: target.manuscriptId,
      database,
      history,
    })
      .then((nextMatching) => {
        if (isCurrent) setMatching(nextMatching);
      })
      .catch((reason) => {
        if (isCurrent) fail(reason);
      });
    return () => {
      isCurrent = false;
    };
  }, [fail, matching, target, zip]);

  // Works out what the choice would do. A later choice makes an earlier
  // answer irrelevant.
  useEffect(() => {
    if (zip === null || target === null || target.kind === 'PARTS') return;
    if (target.kind === 'UPDATE' && matching === null) return;
    let isCurrent = true;
    const compare = async () => {
      const stores = getWorkspaceStores();
      const incoming = await buildIncomingPaper({
        zip,
        target:
          target.kind === 'UPDATE' && matching !== null
            ? { ...target, matches: matching.matches }
            : { kind: 'NEW' },
        sourceName: file.name,
        database: stores.database,
        history: stores.history,
      });
      const nextReview = await reviewWorkspaceImport(stores, incoming);
      if (isCurrent) setReview(nextReview);
    };
    compare().catch((reason) => {
      if (isCurrent) fail(reason);
    });
    return () => {
      isCurrent = false;
    };
  }, [fail, file.name, matching, target, zip]);

  const chooseTarget = (nextTarget: PaperZipTargetChoice) => {
    setError(null);
    setReview(null);
    setMatching(null);
    setTarget(nextTarget);
  };

  const changeMatch = (
    part: PaperPart,
    entryKey: string,
    recordId: string | null,
  ) => {
    if (matching === null) return;
    setError(null);
    setReview(null);
    setMatching({
      ...matching,
      matches: {
        ...matching.matches,
        [part]: { ...matching.matches[part], [entryKey]: recordId },
      },
    });
  };

  const runImport = async (choices: ReadonlyMap<string, MergeChoice>) => {
    if (review === null || isImporting) return;
    setIsImporting(true);
    registerCommitState(true);
    setError(null);
    try {
      const stores = getWorkspaceStores();
      const result = await applyWorkspaceImport({
        stores,
        review,
        choices,
        sourceName: file.name,
      });
      if (isNewManuscript) {
        await stores.database.table('manuscript').delete(openManuscriptId);
      }
      reopenWithNotice(
        buildManuscriptComposerPath(result.manuscriptId ?? openManuscriptId),
        describeImportResult(result, file.name),
      );
    } catch (reason) {
      fail(reason);
      setIsImporting(false);
      registerCommitState(false);
    }
  };

  // Ids settle what belongs together. Without them the author has to agree.
  const needsMatching =
    target?.kind === 'UPDATE' &&
    zip?.manifest.identity?.manuscript.id !== target.manuscriptId;

  return {
    zip,
    papers,
    target,
    chooseTarget,
    matching: needsMatching ? matching : null,
    changeMatch,
    review,
    isImporting,
    error,
    runImport,
  };
};
