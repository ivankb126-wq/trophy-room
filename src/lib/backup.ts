import type { StoredFile, StoredRecord } from './db.ts';

export const BACKUP_APP = 'trophy-room';
/** 1: records only. 2: records plus Ivan's screenshots. */
export const BACKUP_VERSION = 2;

export interface BackupFileEntry {
  key: string;
  type: string;
  /** File content, base64 encoded. */
  data: string;
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  records: StoredRecord[];
  files: BackupFileEntry[];
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

function fromBase64(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function makeBackup(records: StoredRecord[], files: StoredFile[] = [], now: Date = new Date()): Promise<BackupFile> {
  const entries: BackupFileEntry[] = [];
  for (const f of files) {
    entries.push({ key: f.key, type: f.blob.type || 'application/octet-stream', data: toBase64(new Uint8Array(await f.blob.arrayBuffer())) });
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    records: [...records].sort((a, b) => a.key.localeCompare(b.key)),
    files: entries.sort((a, b) => a.key.localeCompare(b.key)),
  };
}

export function backupFileName(now: Date = new Date()): string {
  return `trophy-room-backup-${now.toISOString().slice(0, 10)}.json`;
}

/** Reads a backup file. Throws an Error with a plain-language message if it is not one. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Trophy Room backup (it is not readable).');
  }
  const b = data as Partial<BackupFile> | null;
  if (!b || b.app !== BACKUP_APP || !Array.isArray(b.records)) {
    throw new Error('This file is not a Trophy Room backup.');
  }
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of Trophy Room. Update the app first.');
  }
  const files = Array.isArray(b.files) ? b.files : [];
  for (const r of b.records) if (!r || typeof r.key !== 'string') throw new Error('This backup file is damaged.');
  for (const f of files) {
    if (!f || typeof f.key !== 'string' || typeof f.data !== 'string') throw new Error('This backup file is damaged.');
  }
  return {
    app: BACKUP_APP,
    version: b.version,
    exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
    records: b.records,
    files,
  };
}

export function backupFilesToBlobs(files: BackupFileEntry[]): StoredFile[] {
  return files.map((f) => ({ key: f.key, blob: new Blob([fromBase64(f.data)], { type: f.type }) }));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A short summary for the import confirmation ("12 trophy ticks, 30 guide ticks, 2 screenshots"). */
export function describeBackup(records: StoredRecord[], fileCount: number): string {
  const count = (prefix: string) => records.filter((r) => r.key.startsWith(prefix)).length;
  const trophies = count('trophy:');
  const guide = count('item:') + count('step:');
  const parts = [plural(trophies, 'trophy tick', 'trophy ticks'), plural(guide, 'guide tick', 'guide ticks')];
  if (fileCount) parts.push(plural(fileCount, 'screenshot', 'screenshots'));
  return parts.join(', ');
}

/**
 * What a backup adds to the phone without removing anything: every record the phone does not have yet.
 * Ticks already on the phone stay as they are. Pinned games from both are kept.
 */
export function recordsToAdd(current: StoredRecord[], incoming: StoredRecord[]): StoredRecord[] {
  const have = new Map(current.map((r) => [r.key, r.value]));
  const out: StoredRecord[] = [];
  for (const r of incoming) {
    if (!have.has(r.key)) {
      out.push(r);
    } else if (r.key === 'setting:pinnedGames' && Array.isArray(r.value) && Array.isArray(have.get(r.key))) {
      const mine = have.get(r.key) as string[];
      const extra = (r.value as string[]).filter((s) => !mine.includes(s));
      if (extra.length) out.push({ key: r.key, value: [...mine, ...extra] });
    }
  }
  return out;
}
