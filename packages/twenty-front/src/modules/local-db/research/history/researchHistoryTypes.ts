// The one format shared by save points, restore, and the workspace archive.
//
// History is content-addressed, as Git's is. Every record is stored once under
// the hash of its canonical JSON, and every embedded image under the hash of
// its bytes, so a save point that changes one caption adds one small object.
// A save point names its parents, so history keeps its order when it moves to
// another browser and two copies can find the version they last shared.

export const RESEARCH_HISTORY_FORMAT = 'researcher-history' as const;
export const RESEARCH_HISTORY_VERSION = 1 as const;

// Lower-case hex SHA-256.
export type ContentHash = string;

export type SavePointKind =
  | 'MANUAL'
  | 'BEFORE_IMPORT'
  | 'AFTER_IMPORT'
  | 'BEFORE_RESTORE'
  | 'AFTER_RESTORE'
  | 'BEFORE_DATA_CHANGE'
  | 'EXPORT';

// Object name (manuscript, manuscriptSection, figure, reference, …) to record
// id to the hash of that record's stored object.
export type SavePointRecords = Record<string, Record<string, ContentHash>>;

export type SavePoint = {
  format: typeof RESEARCH_HISTORY_FORMAT;
  schemaVersion: typeof RESEARCH_HISTORY_VERSION;
  // Hash of every other field, so an altered save point can be detected.
  id: ContentHash;
  manuscriptId: string;
  // Empty for the first save point; two after a merge of diverged copies.
  parentIds: ContentHash[];
  kind: SavePointKind;
  message: string;
  createdAt: string;
  authorName?: string;
  records: SavePointRecords;
};

// Stands in for a data URL inside a stored record.
export type StoredAssetReference = {
  $asset: ContentHash;
  mimeType: string;
};

export type StoredObject =
  | { kind: 'RECORD'; hash: ContentHash; json: string }
  | { kind: 'ASSET'; hash: ContentHash; mimeType: string; bytes: Uint8Array };

// What stays of an automatic save point the author removed to free space. The
// save points made from it still name it as a parent, so its place in the
// history has to stay known. An archive that carries a history carries these.
export type RemovedSavePoint = Pick<
  SavePoint,
  'id' | 'manuscriptId' | 'parentIds' | 'kind' | 'createdAt'
> & { removedAt: string };

export type ResearchHistoryStore = {
  putObjects: (objects: StoredObject[]) => Promise<void>;
  getObject: (hash: ContentHash) => Promise<StoredObject | undefined>;
  // Rejects a save point whose id, parents or objects do not check out. A
  // parent may be stored or known as removed; put removed ones first.
  putSavePoint: (savePoint: SavePoint) => Promise<void>;
  getSavePoint: (id: ContentHash) => Promise<SavePoint | undefined>;
  // Newest first.
  listSavePoints: (manuscriptId: string) => Promise<SavePoint[]>;
  putRemovedSavePoints: (removed: RemovedSavePoint[]) => Promise<void>;
  listRemovedSavePoints: (manuscriptId: string) => Promise<RemovedSavePoint[]>;
  listManuscriptIds: () => Promise<string[]>;
  getHead: (manuscriptId: string) => Promise<ContentHash | undefined>;
  setHead: (manuscriptId: string, id: ContentHash) => Promise<void>;
};
