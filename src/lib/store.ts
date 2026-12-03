// In-memory copy of the on-device data, kept in step with IndexedDB.
// Reads are instant; writes update memory first, then save in the background.

import { useEffect, useState } from 'preact/hooks';
import type { Grade } from '../shared/psn-types.ts';
import {
  deleteFile,
  deleteRecord,
  getAllFiles,
  getAllRecords,
  putFile,
  putRecord,
  replaceEverything,
  type StoredFile,
  type StoredRecord,
} from './db.ts';

const records = new Map<string, unknown>();
const files = new Map<string, Blob>();
const objectUrls = new Map<string, string>();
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
    for (const f of await getAllFiles()) files.set(f.key, f.blob);
  } catch {
    storageWorks = false;
  }
}

function failed(err: Error): void {
  lastSaveError = err?.message ?? 'Saving failed';
  notify();
}

function save(key: string, value: unknown | undefined): void {
  if (value === undefined) records.delete(key);
  else records.set(key, value);
  notify();
  (value === undefined ? deleteRecord(key) : putRecord(key, value)).catch(failed);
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

// ---- Guide ticks (by stable id, so they survive guide updates) -------------

export function isItemTicked(slug: string, itemId: string): boolean {
  return records.has(`item:${slug}:${itemId}`);
}

export function setItemTicked(slug: string, itemId: string, on: boolean): void {
  save(`item:${slug}:${itemId}`, on ? { tickedAt: new Date().toISOString() } : undefined);
}

export function isStepTicked(slug: string, stepId: string): boolean {
  return records.has(`step:${slug}:${stepId}`);
}

export function setStepTicked(slug: string, stepId: string, on: boolean): void {
  save(`step:${slug}:${stepId}`, on ? { tickedAt: new Date().toISOString() } : undefined);
}

/** The chapter Ivan says he is on ("I'm on chapter 5"), if set. */
export function getCurrentSection(slug: string): string | undefined {
  return records.get(`chapter:${slug}`) as string | undefined;
}

export function setCurrentSection(slug: string, sectionId: string | undefined): void {
  save(`chapter:${slug}`, sectionId);
}

/** The tab last open for a game, so the game opens where he was. */
export function getLastTab(slug: string): string | undefined {
  return records.get(`tab:${slug}`) as string | undefined;
}

export function setLastTab(slug: string, tab: string): void {
  if (records.get(`tab:${slug}`) !== tab) save(`tab:${slug}`, tab);
}

// ---- Ivan's own screenshots ------------------------------------------------

export interface Screenshot {
  key: string;
  url: string;
  addedAt: number;
}

export function screenshotsFor(slug: string, itemId: string): Screenshot[] {
  const prefix = `shot:${slug}:${itemId}:`;
  const out: Screenshot[] = [];
  for (const [key, blob] of files) {
    if (!key.startsWith(prefix)) continue;
    let url = objectUrls.get(key);
    if (!url) {
      url = URL.createObjectURL(blob);
      objectUrls.set(key, url);
    }
    out.push({ key, url, addedAt: Number(key.slice(prefix.length)) || 0 });
  }
  return out.sort((a, b) => a.addedAt - b.addedAt);
}

export async function addScreenshot(slug: string, itemId: string, blob: Blob): Promise<void> {
  const key = `shot:${slug}:${itemId}:${Date.now()}`;
  await putFile(key, blob);
  files.set(key, blob);
  notify();
}

export function removeScreenshot(key: string): void {
  files.delete(key);
  const url = objectUrls.get(key);
  if (url) URL.revokeObjectURL(url);
  objectUrls.delete(key);
  notify();
  deleteFile(key).catch(failed);
}

// ---- Settings --------------------------------------------------------------

export interface Settings {
  /** Show hidden trophy names without tapping. */
  showSpoilers: boolean;
  gamesSort: 'closest' | 'played' | 'az' | 'quickest';
  lastBackupAt: string | null;
  /** When the ticks from the old Mafia tracker were brought over. */
  oldTrackerImportedAt: string | null;
  /** Games Ivan is playing right now, shown first (slugs, in the order he pinned them). */
  pinnedGames: string[];
  /** The screen open when the app was last used, so a fresh start returns there. */
  lastScreen: string | null;
  /** Hide finished items in the chapter lists. */
  hideDone: boolean;
  /** When the PSN token was last renewed (or first seen working), for the "renew soon" reminder. */
  tokenRenewedAt: string | null;
}

const DEFAULTS: Settings = { showSpoilers: false, gamesSort: 'closest', lastBackupAt: null, oldTrackerImportedAt: null, pinnedGames: [], lastScreen: null, hideDone: false, tokenRenewedAt: null };

export function getSetting<K extends keyof Settings>(name: K): Settings[K] {
  const v = records.get(`setting:${name}`);
  return (v === undefined ? DEFAULTS[name] : v) as Settings[K];
}

export function setSetting<K extends keyof Settings>(name: K, value: Settings[K]): void {
  save(`setting:${name}`, value);
}

export function isPinned(slug: string): boolean {
  return getSetting('pinnedGames').includes(slug);
}

export function setPinned(slug: string, on: boolean): void {
  const rest = getSetting('pinnedGames').filter((s) => s !== slug);
  setSetting('pinnedGames', on ? [...rest, slug] : rest);
}

// ---- Backup ----------------------------------------------------------------

export function allRecords(): StoredRecord[] {
  return [...records].map(([key, value]) => ({ key, value }));
}

export function allFiles(): StoredFile[] {
  return [...files].map(([key, blob]) => ({ key, blob }));
}

/** Adds records and files from a backup without removing anything already saved. */
export async function addAll(nextRecords: StoredRecord[], nextFiles: StoredFile[]): Promise<void> {
  await Promise.all([...nextRecords.map((r) => putRecord(r.key, r.value)), ...nextFiles.map((f) => putFile(f.key, f.blob))]);
  for (const r of nextRecords) records.set(r.key, r.value);
  for (const f of nextFiles) files.set(f.key, f.blob);
  notify();
}

export async function replaceAll(nextRecords: StoredRecord[], nextFiles: StoredFile[]): Promise<void> {
  await replaceEverything(nextRecords, nextFiles);
  records.clear();
  for (const r of nextRecords) records.set(r.key, r.value);
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
  files.clear();
  for (const f of nextFiles) files.set(f.key, f.blob);
  notify();
}
