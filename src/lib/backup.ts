import type { StoredRecord } from './db.ts';

export const BACKUP_APP = 'trophy-room';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  records: StoredRecord[];
}

export function makeBackup(records: StoredRecord[], now: Date = new Date()): BackupFile {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    records: [...records].sort((a, b) => a.key.localeCompare(b.key)),
  };
}

export function backupFileName(now: Date = new Date()): string {
  const d = now.toISOString().slice(0, 10);
  return `trophy-room-backup-${d}.json`;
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
  for (const r of b.records) {
    if (!r || typeof r.key !== 'string') throw new Error('This backup file is damaged.');
  }
  return {
    app: BACKUP_APP,
    version: b.version,
    exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
    records: b.records,
  };
}

/** A short summary for the import confirmation ("12 trophy ticks, 2 settings"). */
export function describeRecords(records: StoredRecord[]): string {
  const ticks = records.filter((r) => r.key.startsWith('trophy:')).length;
  const settings = records.filter((r) => r.key.startsWith('setting:')).length;
  const other = records.length - ticks - settings;
  const parts = [`${ticks} trophy ${ticks === 1 ? 'tick' : 'ticks'}`, `${settings} ${settings === 1 ? 'setting' : 'settings'}`];
  if (other) parts.push(`${other} other saved ${other === 1 ? 'item' : 'items'}`);
  return parts.join(', ');
}
