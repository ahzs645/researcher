import { getTwentyRawPathPrefix } from '@/local-db/twenty-local/getTwentyPublicBasePath';

// The path without the deploy sub-path (e.g. `/researcher`), so the bridge's
// own addresses match on project sites too.
export const getBridgeRelativePathname = (): string => {
  const rawPathPrefix = getTwentyRawPathPrefix();
  const { pathname } = window.location;

  return rawPathPrefix.length > 0 && pathname.startsWith(rawPathPrefix)
    ? pathname.slice(rawPathPrefix.length) || '/'
    : pathname;
};
