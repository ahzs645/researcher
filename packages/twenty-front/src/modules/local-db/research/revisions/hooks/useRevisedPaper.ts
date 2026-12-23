import { useState } from 'react';

import { type JournalStyle } from '@/local-db/research/manuscript/manuscriptTypes';
import {
  readRevisedPaper,
  type RevisedPaper,
} from '@/local-db/research/revisions/createMarkedPaper';

import { CURRENT_VERSION, type PaperVersions } from './usePaperVersions';

// The paper as it is now, read for its line numbers and for what changed since
// it was sent. Read again before each export: a word added on page 1 moves
// every line after it.
export const useRevisedPaper = ({
  style,
  sentVersionId,
  versions: { savePoints, loadVersion },
}: {
  style: JournalStyle;
  sentVersionId: string;
  versions: PaperVersions;
}) => {
  const [revised, setRevised] = useState<RevisedPaper | null>(null);
  const [isReading, setIsReading] = useState(false);

  const read = async (): Promise<RevisedPaper> => {
    setIsReading(true);
    try {
      const current = await loadVersion(CURRENT_VERSION);
      const isKnown = savePoints.some(({ id }) => id === sentVersionId);
      const next = await readRevisedPaper(
        isKnown ? await loadVersion(sentVersionId) : null,
        current,
        style,
      );
      setRevised(next);
      return next;
    } finally {
      setIsReading(false);
    }
  };

  return { revised, isReading, read };
};
