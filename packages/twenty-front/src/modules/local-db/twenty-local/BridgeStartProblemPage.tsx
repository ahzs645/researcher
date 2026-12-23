import { useState } from 'react';
import { Button } from 'twenty-ui/input';

import { BridgePageCard } from '@/local-db/twenty-local/BridgePageCard';
import {
  describeWorkspaceCopy,
  downloadBridgeWorkspaceCopy,
} from '@/local-db/twenty-local/downloadBridgeWorkspaceCopy';
import { getResearchSeedMode } from '@/local-db/twenty-local/getResearchSeedMode';

// Shown instead of an empty page when the workspace cannot be opened, so that
// nobody clears their browser data to get rid of a blank screen.
export const BridgeStartProblemPage = ({ reason }: { reason: string }) => {
  const [notice, setNotice] = useState<string | null>(null);

  const downloadCopy = () =>
    downloadBridgeWorkspaceCopy(getResearchSeedMode())
      .then((copy) => setNotice(describeWorkspaceCopy(copy)))
      .catch(() => setNotice('What is stored here could not be read either.'));

  return (
    <BridgePageCard>
      <h1>Researcher could not open your workspace</h1>
      <p>
        Nothing was deleted. Close other Researcher tabs and try again. Do not
        clear this site’s data in the browser: that is where your papers are.
      </p>
      <Button
        title="Try again"
        variant="primary"
        accent="blue"
        onClick={() => window.location.reload()}
      />
      <Button
        title="Download a copy of my papers"
        variant="secondary"
        onClick={() => void downloadCopy()}
      />
      {notice !== null ? <p role="status">{notice}</p> : null}
      <p>What the browser said: {reason}</p>
    </BridgePageCard>
  );
};
