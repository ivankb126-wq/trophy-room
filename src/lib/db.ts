// On-device storage (IndexedDB). Everything Ivan saves by hand lives here:
// manual trophy ticks, settings, and later guide ticks, notes and screenshots.
//
// One "records" store holds plain JSON values under string keys:
//   trophy:<npCommunicationId>:<trophyId>   a manual trophy tick
//   setting:<name>                          a setting
// Keeping it to one generic store makes the backup a simple list of records.

const DB_NAME = 'trophy-room';
const DB_VERSION = 1;
const RECORDS = 'records';

export type RecordValue = unknown;
export interface StoredRecord {
  key: string;
  value: RecordValue;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS);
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

export async function getAllRecords(): Promise<StoredRecord[]> {
  const db = await openDb();
  const tx = db.transaction(RECORDS, 'readonly');
  const store = tx.objectStore(RECORDS);
  const keysReq = store.getAllKeys();
  const valuesReq = store.getAll();
  await done(tx);
  return (keysReq.result as string[]).map((key, i) => ({ key, value: valuesReq.result[i] }));
}

export async function putRecord(key: string, value: RecordValue): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(RECORDS, 'readwrite');
  tx.objectStore(RECORDS).put(value, key);
  await done(tx);
}

export async function deleteRecord(key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(RECORDS, 'readwrite');
  tx.objectStore(RECORDS).delete(key);
  await done(tx);
}

/** Replaces everything with the given records (used by Import backup). */
export async function replaceAllRecords(records: StoredRecord[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(RECORDS, 'readwrite');
  const store = tx.objectStore(RECORDS);
  store.clear();
  for (const r of records) store.put(r.value, r.key);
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
