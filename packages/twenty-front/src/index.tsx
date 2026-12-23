import { Provider as JotaiProvider } from 'jotai';
import ReactDOM from 'react-dom/client';

import { App } from '@/app/components/App';
import {
  getTwentyDataBridgeConfig,
  isTwentyDataBridgeConfigured,
} from '@/local-db/twenty-local/getTwentyDataBridgeConfig';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import 'react-loading-skeleton/dist/skeleton.css';
import 'twenty-ui/style.css';
import 'twenty-ui/theme-light.css';
import 'twenty-ui/theme-dark.css';
import './index.css';

const root = ReactDOM.createRoot(
  document.getElementById('root') ?? document.body,
);

const renderApp = async () => {
  const twentyDataBridgeConfig = getTwentyDataBridgeConfig();

  if (isTwentyDataBridgeConfigured(twentyDataBridgeConfig)) {
    const [
      { startLocalTwentyWorker },
      { seedTwentyBridgeAuthState },
      { getTwentyLocalObjectRoutePath, defaultTwentyLocalObjectConfig },
      { ensureBridgeDataSourceSeeded },
      {
        isBridgeResetPath,
        resetBridgeWorkspace,
        takeAutomatedResetConfirmation,
      },
      { getTwentyRawPathPrefix },
    ] = await Promise.all([
      import('@/local-db/twenty-local/startLocalTwentyWorker'),
      import('@/local-db/twenty-local/seedTwentyBridgeAuthState'),
      import('@/local-db/twenty-local/twentyLocalObjectConfigs'),
      import('@/local-db/data-source/buildBridgeDataSource'),
      import('@/local-db/twenty-local/resetBridgeWorkspace'),
      import('@/local-db/twenty-local/getTwentyPublicBasePath'),
    ]);

    // Strip the deploy sub-path (e.g. `/researcher`) before comparing, since
    // `window.location.pathname` includes it but our route constants don't.
    const rawPathPrefix = getTwentyRawPathPrefix();

    // `/reset` asks first, and nothing else starts while it does, so no
    // database is open. Tests can confirm beforehand; a link cannot.
    if (isBridgeResetPath()) {
      if (takeAutomatedResetConfirmation()) {
        await resetBridgeWorkspace('blank');
        await resetBridgeWorkspace('demo');
        window.history.replaceState(null, '', `${rawPathPrefix}/`);
      } else {
        const [{ BridgeResetPage }, { getResearchSeedMode }] =
          await Promise.all([
            import('@/local-db/twenty-local/BridgeResetPage'),
            import('@/local-db/twenty-local/getResearchSeedMode'),
          ]);
        const openWorkspace = () =>
          window.location.replace(`${rawPathPrefix}/`);
        root.render(
          <JotaiProvider store={jotaiStore}>
            <BridgeResetPage
              initialMode={getResearchSeedMode()}
              onCancel={openWorkspace}
              onErase={async (mode) => {
                await resetBridgeWorkspace(mode);
                openWorkspace();
              }}
            />
          </JotaiProvider>,
        );
        return;
      }
    }

    seedTwentyBridgeAuthState();
    await ensureBridgeDataSourceSeeded();
    await startLocalTwentyWorker();
    const relativePathname =
      rawPathPrefix.length > 0 &&
      window.location.pathname.startsWith(rawPathPrefix)
        ? window.location.pathname.slice(rawPathPrefix.length) || '/'
        : window.location.pathname;

    const isBridgeIndexPath =
      relativePathname === '/' ||
      relativePathname === '/welcome' ||
      relativePathname === '/demo' ||
      relativePathname === '/localdb' ||
      relativePathname === '/convex';

    if (isBridgeIndexPath) {
      const target = getTwentyLocalObjectRoutePath({
        dataMode: twentyDataBridgeConfig.mode,
        objectNamePlural: defaultTwentyLocalObjectConfig.objectNamePlural,
      });

      // Re-add the sub-path because raw history is not basename-aware.
      window.history.replaceState(null, '', `${rawPathPrefix}${target}`);
    }
  }

  root.render(<App />);
};

void renderApp().catch(async (error: unknown) => {
  if (!isTwentyDataBridgeConfigured(getTwentyDataBridgeConfig())) throw error;
  // oxlint-disable-next-line no-console
  console.error(error);
  const { BridgeStartProblemPage } = await import(
    '@/local-db/twenty-local/BridgeStartProblemPage'
  );
  root.render(
    <JotaiProvider store={jotaiStore}>
      <BridgeStartProblemPage
        reason={error instanceof Error ? error.message : String(error)}
      />
    </JotaiProvider>,
  );
});
