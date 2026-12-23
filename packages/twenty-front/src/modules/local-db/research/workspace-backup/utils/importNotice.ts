import { getTwentyRawPathPrefix } from '@/local-db/twenty-local/getTwentyPublicBasePath';

const IMPORT_NOTICE_STORAGE_KEY = 'researcher-import-notice';

// An import changes records behind the back of everything already loaded, so
// the page starts again and says there what was done.
export const reopenWithNotice = (path: string, notice: string): void => {
  window.sessionStorage.setItem(IMPORT_NOTICE_STORAGE_KEY, notice);
  window.location.assign(`${getTwentyRawPathPrefix()}${path}`);
};

export const takeImportNotice = (): string | null => {
  const notice = window.sessionStorage.getItem(IMPORT_NOTICE_STORAGE_KEY);
  window.sessionStorage.removeItem(IMPORT_NOTICE_STORAGE_KEY);
  return notice;
};
