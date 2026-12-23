import { type CloudAccount, type CloudBackupFile } from './cloudBackupService';

// What this browser remembers about backups on the internet, next to what it
// remembers about its other backups. No token and no upload address: those stay
// in memory.
export type CloudBackupState = {
  // Tells this browser's backups from those of the author's other computers.
  browserId: string;
  // The author's own, when they typed one in.
  clientId?: string;
  // Shown on the page, and offered to the service so it does not ask again.
  account?: CloudAccount;
  lastSave?: { at: string; fingerprint: string; fileId: string };
  // Backups from other browsers that were imported here, or that the author
  // chose to leave.
  settledFileIds: string[];
  autoSave: { isOn: boolean; everyMinutes: number };
  keep: { isOn: boolean; count: number };
};

export const AUTO_SAVE_INTERVALS = [15, 30, 60, 240] as const;
export const KEEP_COUNTS = [5, 10, 20, 50] as const;
const MAXIMUM_SETTLED = 500;

export const createCloudBackupState = (): CloudBackupState => ({
  browserId: crypto.randomUUID(),
  settledFileIds: [],
  autoSave: { isOn: false, everyMinutes: 30 },
  keep: { isOn: false, count: 20 },
});

export const settleFiles = (
  state: CloudBackupState,
  fileIds: string[],
): CloudBackupState => ({
  ...state,
  settledFileIds: [...new Set([...state.settledFileIds, ...fileIds])].slice(
    -MAXIMUM_SETTLED,
  ),
});

const byNewest = (first: CloudBackupFile, second: CloudBackupFile): number =>
  Date.parse(second.createdAt) - Date.parse(first.createdAt);

// The newest backup of every other browser, unless it was dealt with. Older
// ones of the same browser are part of it.
export const findUnseenBackups = (
  files: CloudBackupFile[],
  { browserId, settledFileIds }: CloudBackupState,
): CloudBackupFile[] => {
  const newestByBrowser = new Map<string, CloudBackupFile>();
  for (const file of [...files].sort(byNewest)) {
    const origin = file.browserId ?? file.id;
    if (!file.isWhole || origin === browserId || newestByBrowser.has(origin)) {
      continue;
    }
    newestByBrowser.set(origin, file);
  }
  return [...newestByBrowser.values()].filter(
    ({ id }) => !settledFileIds.includes(id),
  );
};

// Only this browser's own: another computer looks after what it saved.
export const findBackupsToTrash = (
  files: CloudBackupFile[],
  { browserId, keep, lastSave }: CloudBackupState,
): CloudBackupFile[] =>
  keep.isOn
    ? files
        .filter((file) => file.isWhole && file.browserId === browserId)
        .sort(byNewest)
        .slice(Math.max(1, keep.count))
        .filter(({ id }) => id !== lastSave?.fileId)
    : [];

export const isAutoSaveDue = (
  { autoSave, lastSave }: CloudBackupState,
  { fingerprint, now }: { fingerprint: string; now: number },
): boolean =>
  autoSave.isOn &&
  lastSave?.fingerprint !== fingerprint &&
  (lastSave === undefined ||
    now - Date.parse(lastSave.at) >= autoSave.everyMinutes * 60_000);

const twoDigits = (value: number): string => String(value).padStart(2, '0');

// The time on the author's clock, so the newest one is easy to see in Drive.
export const cloudBackupFilename = (at: Date): string =>
  `researcher-workspace-${at.getFullYear()}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())}-${twoDigits(at.getHours())}${twoDigits(at.getMinutes())}.zip`;

const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'Mac'],
  [/Linux/, 'Linux'],
];

export const describeBrowser = (userAgent: string): string => {
  const nameIn = (names: [RegExp, string][], fallback: string) =>
    names.find(([pattern]) => pattern.test(userAgent))?.[1] ?? fallback;
  return `${nameIn(BROWSERS, 'a browser')} on ${nameIn(SYSTEMS, 'a computer')}`;
};
