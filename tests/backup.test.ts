import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { backupFilesToBlobs, describeBackup, makeBackup, parseBackup, recordsToAdd } from '../src/lib/backup.ts';
import { getAllFiles, getAllRecords, putFile, putRecord, replaceEverything } from '../src/lib/db.ts';

const sortByKey = <T extends { key: string }>(r: T[]) => [...r].sort((a, b) => a.key.localeCompare(b.key));

describe('backup round trip', () => {
  it('export then import restores exactly the same ticks, settings and screenshots', async () => {
    await putRecord('trophy:NPWR38792_00:12', { tickedAt: '2026-12-03T20:00:00.000Z', grade: 'gold' });
    await putRecord('item:mafia-the-old-country:c1-letter', { tickedAt: '2026-12-03T20:05:00.000Z' });
    await putRecord('step:mafia-the-old-country:s1-play-story', { tickedAt: '2026-12-03T20:06:00.000Z' });
    await putRecord('chapter:mafia-the-old-country', 'chapter-1');
    await putRecord('setting:showSpoilers', true);
    const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 250, 251, 252]);
    await putFile('shot:mafia-the-old-country:c1-letter:1764792000000', new Blob([photoBytes], { type: 'image/jpeg' }));

    const records = await getAllRecords();
    const files = await getAllFiles();
    const text = JSON.stringify(await makeBackup(records, files, new Date('2026-12-03T22:00:00Z')));

    // The phone loses its data, then the backup is imported.
    await replaceEverything([], []);
    expect(await getAllRecords()).toEqual([]);
    const parsed = parseBackup(text);
    await replaceEverything(parsed.records, backupFilesToBlobs(parsed.files));

    expect(sortByKey(await getAllRecords())).toEqual(sortByKey(records));
    const restored = await getAllFiles();
    expect(restored.map((f) => f.key)).toEqual(['shot:mafia-the-old-country:c1-letter:1764792000000']);
    expect(new Uint8Array(await restored[0]!.blob.arrayBuffer())).toEqual(photoBytes);
    expect(restored[0]!.blob.type).toBe('image/jpeg');
    expect(describeBackup(parsed.records, parsed.files.length)).toBe('1 trophy tick, 2 guide ticks, 1 screenshot');
  });

  it('still reads version 1 backups (no screenshots)', () => {
    const v1 = parseBackup('{"app":"trophy-room","version":1,"exportedAt":"2026-12-01T00:00:00Z","records":[{"key":"setting:showSpoilers","value":true}]}');
    expect(v1.files).toEqual([]);
    expect(v1.records).toHaveLength(1);
  });

  it('rejects files that are not backups, in plain language', () => {
    expect(() => parseBackup('hello')).toThrow('not a Trophy Room backup');
    expect(() => parseBackup('{"app":"pantry-planner","records":[]}')).toThrow('not a Trophy Room backup');
    expect(() => parseBackup('{"app":"trophy-room","version":99,"records":[]}')).toThrow('newer version');
    expect(() => parseBackup('{"app":"trophy-room","version":2,"records":[{"value":1}]}')).toThrow('damaged');
  });
});

describe('adding a backup without removing anything', () => {
  const phone = [
    { key: 'item:mafia:a', value: { tickedAt: '2026-12-04T10:00:00.000Z' } },
    { key: 'setting:pinnedGames', value: ['mafia'] },
    { key: 'chapter:mafia', value: 'c5' },
  ];
  const backup = [
    { key: 'item:mafia:a', value: { tickedAt: '2026-12-01T10:00:00.000Z' } },
    { key: 'item:mafia:b', value: { tickedAt: '2026-12-01T10:00:00.000Z' } },
    { key: 'setting:pinnedGames', value: ['alan-wake-2', 'mafia'] },
    { key: 'chapter:mafia', value: 'c3' },
  ];
  it('adds only what the phone does not have, and keeps the phone version of the rest', () => {
    expect(recordsToAdd(phone, backup)).toEqual([
      { key: 'item:mafia:b', value: { tickedAt: '2026-12-01T10:00:00.000Z' } },
      { key: 'setting:pinnedGames', value: ['mafia', 'alan-wake-2'] },
    ]);
  });
  it('adds nothing when the backup is already on the phone', () => {
    expect(recordsToAdd(backup, backup)).toEqual([]);
  });
});
