import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { describeRecords, makeBackup, parseBackup } from '../src/lib/backup.ts';
import { getAllRecords, putRecord, replaceAllRecords } from '../src/lib/db.ts';

describe('backup round trip', () => {
  it('export then import restores exactly the same records', async () => {
    await putRecord('trophy:NPWR38792_00:12', { tickedAt: '2026-12-03T20:00:00.000Z', grade: 'gold' });
    await putRecord('trophy:NPWR38792_00:40', { tickedAt: '2026-12-03T21:00:00.000Z', grade: 'bronze' });
    await putRecord('setting:showSpoilers', true);
    const before = await getAllRecords();

    const text = JSON.stringify(makeBackup(before, new Date('2026-12-03T22:00:00Z')));

    // The phone loses its data, then the backup is imported.
    await replaceAllRecords([]);
    expect(await getAllRecords()).toEqual([]);
    const parsed = parseBackup(text);
    await replaceAllRecords(parsed.records);

    const sortByKey = (r: { key: string }[]) => [...r].sort((a, b) => a.key.localeCompare(b.key));
    expect(sortByKey(await getAllRecords())).toEqual(sortByKey(before));
    expect(parsed.exportedAt).toBe('2026-12-03T22:00:00.000Z');
    expect(describeRecords(parsed.records)).toBe('2 trophy ticks, 1 setting');
  });

  it('rejects files that are not backups, in plain language', () => {
    expect(() => parseBackup('hello')).toThrow('not a Trophy Room backup');
    expect(() => parseBackup('{"app":"pantry-planner","records":[]}')).toThrow('not a Trophy Room backup');
    expect(() => parseBackup('{"app":"trophy-room","version":99,"records":[]}')).toThrow('newer version');
    expect(() => parseBackup('{"app":"trophy-room","version":1,"records":[{"value":1}]}')).toThrow('damaged');
  });
});
