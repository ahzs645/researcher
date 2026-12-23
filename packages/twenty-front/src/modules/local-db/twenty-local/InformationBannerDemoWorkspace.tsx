import { useEffect, useState } from 'react';

import { InformationBanner } from '@/information-banner/components/InformationBanner';
import { getBridgeDatabaseNames } from '@/local-db/data-source/bridgeDatabaseNames';
import { isBridgeDemoOpen } from '@/local-db/data-source/buildBridgeDataSource';
import { getTwentyRawPathPrefix } from '@/local-db/twenty-local/getTwentyPublicBasePath';
import { isTwentyDataBridgeMode } from '@/local-db/twenty-local/isLocalTwentyDataMode';
import { countStoredPapers } from '@/local-db/twenty-local/readBridgeDatabase';

const DemoWorkspaceBanner = () => {
  const [paperCount, setPaperCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    void countStoredPapers(getBridgeDatabaseNames('blank').records)
      .then((count) => {
        if (isMounted) setPaperCount(count);
      })
      .catch(() => undefined);
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <InformationBanner
      componentInstanceId="information-banner-demo-workspace"
      variant="secondary"
      message={
        paperCount > 0
          ? `This is the demo. Your own workspace is separate and has ${paperCount} ${paperCount === 1 ? 'paper' : 'papers'}.`
          : 'This is the demo, with sample papers. Your own workspace is separate.'
      }
      buttonTitle="Go to my workspace"
      buttonOnClick={() => {
        window.location.assign(`${getTwentyRawPathPrefix()}/`);
      }}
    />
  );
};

// Someone who used the demo before it had a database of its own finds that
// work in the workspace, so the demo always says where the workspace is.
export const InformationBannerDemoWorkspace = () =>
  isTwentyDataBridgeMode() && isBridgeDemoOpen() ? (
    <DemoWorkspaceBanner />
  ) : null;
