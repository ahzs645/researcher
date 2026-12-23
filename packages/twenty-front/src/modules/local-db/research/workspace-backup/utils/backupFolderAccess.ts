// Only some browsers let a page write to a folder, and the types for it are
// not part of TypeScript's own yet.
type PermissionOptions = { mode: 'read' | 'readwrite' };
type HandleWithPermission = FileSystemDirectoryHandle & {
  queryPermission: (options: PermissionOptions) => Promise<PermissionState>;
  requestPermission: (options: PermissionOptions) => Promise<PermissionState>;
};
type WindowWithFolders = Window & {
  showDirectoryPicker?: (
    options: PermissionOptions & { id?: string },
  ) => Promise<FileSystemDirectoryHandle>;
};

export const canUseFolders = (): boolean =>
  typeof (window as WindowWithFolders).showDirectoryPicker === 'function';

// Null when the author closes the picker.
export const pickBackupFolder =
  async (): Promise<FileSystemDirectoryHandle | null> => {
    try {
      return (
        (await (window as WindowWithFolders).showDirectoryPicker?.({
          id: 'researcher-backup',
          mode: 'readwrite',
        })) ?? null
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null;
      }
      throw error;
    }
  };

// The browser forgets a permission between visits and asks again.
export const hasFolderPermission = async (
  handle: FileSystemDirectoryHandle,
): Promise<boolean> => {
  const folder = handle as HandleWithPermission;
  const options: PermissionOptions = { mode: 'readwrite' };
  return (
    (await folder.queryPermission(options)) === 'granted' ||
    (await folder.requestPermission(options)) === 'granted'
  );
};
