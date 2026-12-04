import { useRef, useState } from 'preact/hooks';
import type { TitlesFile } from '../shared/psn-types.ts';
import { BackIcon, TickBox } from '../components/ui.tsx';
import { REPO_URL, SYNC_WORKFLOW_URL } from '../config.ts';
import { backupFileName, backupFilesToBlobs, describeBackup, makeBackup, parseBackup, recordsToAdd } from '../lib/backup.ts';
import { formatDay, formatSyncTime } from '../lib/games.ts';
import { backFromPage } from '../lib/nav.ts';
import {
  addAll,
  allFiles,
  allRecords,
  getCurrentSection,
  getSetting,
  isItemTicked,
  setCurrentSection,
  setItemTicked, lastSaveError, replaceAll, setSetting, storageWorks, useStore } from '../lib/store.ts';

const ERROR_TEXT = {
  'missing-token': 'The PSN token is not set up yet.',
  'token-expired': 'The PSN token has expired or is wrong.',
  'sync-failed': 'The last sync failed. It tries again at the next sync.',
} as const;

async function shareOrDownload(name: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type: 'application/json' });
  // On the iPhone the share sheet lets you "Save to Files"; downloads are unreliable in a home screen app.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export function SettingsPage({ data }: { data: TitlesFile | null }) {
  useStore();
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importMode = useRef<'add' | 'replace'>('add');
  const showSpoilers = getSetting('showSpoilers');
  const lastBackupAt = getSetting('lastBackupAt');
  const status = data?.status;

  const exportBackup = async () => {
    const now = new Date();
    const backup = await makeBackup(allRecords(), allFiles(), now);
    const result = await shareOrDownload(backupFileName(now), JSON.stringify(backup));
    if (result === 'cancelled') return;
    setSetting('lastBackupAt', now.toISOString());
    setMessage({
      kind: 'ok',
      text: `Backup made: ${describeBackup(backup.records, backup.files.length)}. Keep the file somewhere safe, for example in iCloud Drive.`,
    });
  };

  const importBackup = async (file: File) => {
    try {
      const backup = parseBackup(await file.text());
      const what = describeBackup(backup.records, backup.files.length);
      const when = backup.exportedAt ? ` from ${formatDay(backup.exportedAt)}` : '';
      if (importMode.current === 'replace') {
        const ok = confirm(`Replace everything with the backup${when}?\n\nIt has ${what}.\n\nEverything saved on this phone now is removed first.`);
        if (!ok) return;
        await replaceAll(backup.records, backupFilesToBlobs(backup.files));
        setMessage({ kind: 'ok', text: `Backup restored: ${what}.` });
        return;
      }
      const haveFiles = new Set(allFiles().map((f) => f.key));
      const addRecords = recordsToAdd(allRecords(), backup.records);
      const addFiles = backup.files.filter((f) => !haveFiles.has(f.key));
      if (!addRecords.length && !addFiles.length) {
        setMessage({ kind: 'ok', text: `Nothing new: everything in the backup${when} is already on this phone.` });
        return;
      }
      const adding = describeBackup(addRecords, addFiles.length);
      const ok = confirm(`Add the backup${when} to this phone?\n\nIt adds ${adding}.\n\nNothing already on this phone is removed.`);
      if (!ok) return;
      await addAll(addRecords, backupFilesToBlobs(addFiles));
      setMessage({ kind: 'ok', text: `Backup added: ${adding}.` });
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <main class="page has-tabbar settings">
      <header class="game-header">
        <a class="icon-button" href={backFromPage('settings')} aria-label="Back">
          <BackIcon />
        </a>
        <h1 class="game-title">Settings</h1>
      </header>

      <section class="settings-card">
        <h2>Trophy sync</h2>
        {status ? (
          <>
            <p class={status.ok ? 'done' : 'warn-text'}>
              {status.ok ? 'Working.' : ERROR_TEXT[status.error ?? 'sync-failed']}{' '}
              {data?.syncedAt ? `Trophies synced ${formatSyncTime(data.syncedAt)}.` : 'Nothing synced yet.'}
            </p>
            {!status.ok && status.message ? <p class="small">{status.message}</p> : null}
          </>
        ) : (
          <p>Trophy data could not be loaded.</p>
        )}
        <p>Trophies sync by themselves at about 06:00 and 18:00.</p>
        <p>
          <a class="button-outline" href={SYNC_WORKFLOW_URL}>
            Sync now
          </a>
        </p>
        <p class="small">Opens GitHub. Tap "Run workflow" there, then come back in about 3 minutes and reopen the app.</p>
        <p>
          <a href="#/renew-token">How to renew the PSN token</a> (needed about every two months)
        </p>
      </section>

      <section class="settings-card">
        <h2>Spoilers</h2>
        <div class="setting-row">
          <TickBox checked={showSpoilers} label="Show hidden trophies" onChange={(v) => setSetting('showSpoilers', v)} />
          <div>
            <p class="setting-label">Show hidden trophies</p>
            <p class="small">When this is off, hidden trophies you have not earned are blurred until you tap them.</p>
          </div>
        </div>
      </section>

      <section class="settings-card">
        <h2>Backup</h2>
        <p>
          Your ticks and your own screenshots are saved only on this phone. iPhone can sometimes clear saved website data, so make a backup now and then and keep
          the file in iCloud Drive.
        </p>
        {!storageWorks ? <p class="warn-text">This browser does not allow saving. Ticks will be lost when you close the app.</p> : null}
        {lastSaveError ? <p class="warn-text">Saving failed: {lastSaveError}</p> : null}
        <p class="small">{lastBackupAt ? `Last backup: ${formatDay(lastBackupAt)}.` : 'No backup made yet.'}</p>
        <div class="button-row">
          <button type="button" class="button-outline" onClick={exportBackup}>
            Export backup
          </button>
          <button
            type="button"
            class="button-outline"
            onClick={() => {
              importMode.current = 'add';
              fileInput.current?.click();
            }}
          >
            Import backup
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const input = e.currentTarget;
              const f = input.files?.[0];
              input.value = '';
              if (f) void importBackup(f);
            }}
          />
        </div>
        <p class="small">
          Import adds the ticks from a backup to the ticks already here. To wipe this phone and use only the backup,{' '}
          <button
            type="button"
            class="link-button"
            onClick={() => {
              importMode.current = 'replace';
              fileInput.current?.click();
            }}
          >
            replace everything with a backup
          </button>
          .
        </p>
        {message ? (
          <p class={message.kind === 'ok' ? 'done' : 'warn-text'} role="status">
            {message.text}
          </p>
        ) : null}
      </section>

      <OldTrackerCard />

      <section class="settings-card">
        <h2>Data sources and credits</h2>
        <p>
          Trophy lists, icons, cover art and your progress come from PlayStation Network, read with the open source{' '}
          <a href="https://github.com/achievements-app/psn-api">psn-api</a> library. It is not an official Sony service.
        </p>
        <p>Guide sources are credited in each guide, under every picture and video.</p>
        <p>Fonts: Kalam and Inter, both under the SIL Open Font License.</p>
      </section>

      <section class="settings-card">
        <h2>About</h2>
        <p>Trophy Room, a personal trophy tracker for {data?.profile.onlineId ?? 'Bistry_'}.</p>
        <p>
          <a href={REPO_URL}>Project on GitHub</a>
        </p>
      </section>
    </main>
  );
}

interface OldTrackerFile {
  slug: string;
  itemIds: string[];
  currentSection?: string;
}

/** One tap to bring the ticks from the old Mafia: The Old Country tracker into the guide. */
function OldTrackerCard() {
  const importedAt = getSetting('oldTrackerImportedAt');
  const [message, setMessage] = useState<string | null>(null);

  const bringOver = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}import/old-mafia-tracker.json`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = (await res.json()) as OldTrackerFile;
      let added = 0;
      for (const id of file.itemIds) {
        if (!isItemTicked(file.slug, id)) {
          setItemTicked(file.slug, id, true);
          added++;
        }
      }
      if (file.currentSection && !getCurrentSection(file.slug)) setCurrentSection(file.slug, file.currentSection);
      setSetting('oldTrackerImportedAt', new Date().toISOString());
      setMessage(`Done: ${added} ticks added to the Mafia: The Old Country guide.`);
    } catch (err) {
      setMessage(`Could not bring them over (${(err as Error).message}). Check your connection and try again.`);
    }
  };

  return (
    <section class="settings-card">
      <h2>Old Mafia tracker</h2>
      <p>
        Your old Mafia: The Old Country tracker had 48 guide items ticked (Prologue to Chapter 6). Tap below to tick them here too. It only adds
        ticks, nothing is removed.
      </p>
      {importedAt ? <p class="small done">Brought over {formatDay(importedAt)}.</p> : null}
      <p>
        <button type="button" class="button-outline" onClick={bringOver}>
          {importedAt ? 'Bring them over again' : 'Bring over my old tracker ticks'}
        </button>
      </p>
      {message ? (
        <p class="done" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
