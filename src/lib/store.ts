// In-memory copy of the on-device records, kept in step with IndexedDB.
// Reads are instant; writes update memory first, then save in the background.

import { useEffect, useState } from 'preact/hooks';
import type { Grade } from '../shared/psn-types.ts';
import { deleteRecord, getAllRecords, putRecord, replaceAllRecords, type StoredRecord } from './db.ts';

const records = new Map<string, unknown>();
const listeners = new Set<() => void>();

/** False if the browser refused storage (for example a private window). */
export let storageWorks = true;
/** Set when a save failed, so Settings can warn. */
export let lastSaveError: string | null = null;

function notify(): void {
  for (const l of listeners) l();
}

export async function initStore(): Promise<void> {
  try {
    for (const r of await getAllRecords()) records.set(r.key, r.value);
  } catch {
    storageWorks = false;
  }
}

function save(key: string, value: unknown | undefined): void {
  if (value === undefined) records.delete(key);
  else records.set(key, value);
  notify();
  const op = value === undefined ? deleteRecord(key) : putRecord(key, value);
  op.catch((err: Error) => {
    lastSaveError = err?.message ?? 'Saving failed';
    notify();
  });
}

/** Re-renders the component whenever saved data changes. */
export function useStore(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

// ---- Manual trophy ticks ---------------------------------------------------

export interface ManualTick {
  tickedAt: string;
  grade: Grade;
}

const tickKey = (gameId: string, trophyId: number) => `trophy:${gameId}:${trophyId}`;

export function getManualTick(gameId: string, trophyId: number): ManualTick | undefined {
  return records.get(tickKey(gameId, trophyId)) as ManualTick | undefined;
}

export function setManualTick(gameId: string, trophyId: number, grade: Grade, on: boolean): void {
  save(tickKey(gameId, trophyId), on ? { tickedAt: new Date().toISOString(), grade } : undefined);
}

/** All manual ticks for one game, by trophy id. */
export function manualTicksFor(gameId: string): Map<number, ManualTick> {
  const prefix = `trophy:${gameId}:`;
  const out = new Map<number, ManualTick>();
  for (const [key, value] of records) {
    if (key.startsWith(prefix)) out.set(Number(key.slice(prefix.length)), value as ManualTick);
  }
  return out;
}

// ---- Settings --------------------------------------------------------------

export interface Settings {
  /** Show hidden trophy names without tapping. */
  showSpoilers: boolean;
  gamesSort: 'closest' | 'played' | 'az';
  lastBackupAt: string | null;
}

const DEFAULTS: Settings = { showSpoilers: false, gamesSort: 'closest', lastBackupAt: null };

export function getSetting<K extends keyof Settings>(name: K): Settings[K] {
  const v = records.get(`setting:${name}`);
  return (v === undefined ? DEFAULTS[name] : v) as Settings[K];
}

export function setSetting<K extends keyof Settings>(name: K, value: Settings[K]): void {
  save(`setting:${name}`, value);
}

// ---- Backup ----------------------------------------------------------------

export function allRecords(): StoredRecord[] {
  return [...records].map(([key, value]) => ({ key, value }));
}

export async function replaceAll(next: StoredRecord[]): Promise<void> {
  await replaceAllRecords(next);
  records.clear();
  for (const r of next) records.set(r.key, r.value);
  notify();
}
