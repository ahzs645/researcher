import { useEffect, useState } from 'react';

import { type ManuscriptBundle } from '@/local-db/research/manuscript/manuscriptAssembly';
import { checkManuscriptFigures } from '@/local-db/research/manuscript/manuscriptFigureCheck';
import { type SubmissionCheck } from '@/local-db/research/manuscript/manuscriptSubmission';

const NO_CHECKS: SubmissionCheck[] = [];

// The figure check of the paper's charts, for its readiness list. The chart
// code loads on demand, so the lines appear a moment after the others.
export const useManuscriptFigureChecks = ({
  numberedFigures,
  style,
}: Pick<ManuscriptBundle, 'numberedFigures' | 'style'>): SubmissionCheck[] => {
  const [checks, setChecks] = useState(NO_CHECKS);

  useEffect(() => {
    let cancelled = false;
    void checkManuscriptFigures(numberedFigures, style)
      .catch(() => NO_CHECKS)
      .then((next) => {
        if (!cancelled) setChecks(next);
      });
    return () => {
      cancelled = true;
    };
  }, [numberedFigures, style]);

  return checks;
};
