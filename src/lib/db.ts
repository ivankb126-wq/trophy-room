// On-device storage (IndexedDB). Everything Ivan saves by hand lives here.
//
// "records": plain JSON values under string keys:
//   trophy:<npCommunicationId>:<trophyId>   manual trophy tick
//   item:<slug>:<itemId>                    guide item tick (collectible, step, optional)
//   step:<slug>:<stepId>                    roadmap step tick
//   chapter:<slug>                          "I'm on this chapter"
//   setting:<name>                          a setting
// "files": Ivan's own screenshots (Blobs) under shot:<slug>:<itemId>:<time>.
// Both go into the backup file.

const DB_NAME = 'trophy-room';
const DB_VERSION = 2;
const RECORDS = 'records';
const FILES = 'files';

export interface StoredRecord {
  key: string;
  value: unknown;
}

export interface StoredFile {
  key: string;
  blob: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS);
        if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Let a later call retry if opening failed (for example in a private window).
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getAll<T>(storeName: string): Promise<{ key: string; value: T }[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const keysReq = store.getAllKeys();
  const valuesReq = store.getAll();
  await done(tx);
  return (keysReq.result as string[]).map((key, i) => ({ key, value: valuesReq.result[i] as T }));
}

async function put(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value, key);
  await done(tx);
}

async function del(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await done(tx);
}

export const getAllRecords = (): Promise<StoredRecord[]> => getAll<unknown>(RECORDS);
export const putRecord = (key: string, value: unknown) => put(RECORDS, key, value);
export const deleteRecord = (key: string) => del(RECORDS, key);

export async function getAllFiles(): Promise<StoredFile[]> {
  return (await getAll<Blob>(FILES)).map(({ key, value }) => ({ key, blob: value }));
}
export const putFile = (key: string, blob: Blob) => put(FILES, key, blob);
export const deleteFile = (key: string) => del(FILES, key);

/** Replaces everything with the given records and files (used by Import backup). */
export async function replaceEverything(records: StoredRecord[], files: StoredFile[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([RECORDS, FILES], 'readwrite');
  const r = tx.objectStore(RECORDS);
  const f = tx.objectStore(FILES);
  r.clear();
  f.clear();
  for (const rec of records) r.put(rec.value, rec.key);
  for (const file of files) f.put(file.blob, file.key);
  await done(tx);
}

/** Asks the browser to keep this site's storage (iOS may still clear it). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
