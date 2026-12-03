// Trophy sync: downloads Ivan's trophy data from Sony and writes data/psn/*.json.
//
//   node scripts/sync/index.ts --out public/data/psn                       (real sync, needs PSN_NPSSO)
//   node scripts/sync/index.ts --fixture fixtures/psn --out public/data/psn (dry run on made-up data)
//   --fallback-url https://.../trophy-room/   when the sync fails, reuse the data on the live site
//
// It always writes a complete data folder when it can, so the site keeps working.
// The result (ok, missing-token, token-expired, sync-failed) goes to GITHUB_OUTPUT as "result".

import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type {
  GameTrophiesFile,
  SyncErrorKind,
  TitlesFile,
} from '../../src/shared/psn-types.ts';
import { AuthError } from './client.ts';
import { createFixtureClient } from './fixture-client.ts';
import type { GamesConfig } from './match.ts';
import { createPsnClient } from './psn-client.ts';
import { runSync } from './sync.ts';

const { values: args } = parseArgs({
  options: {
    out: { type: 'string', default: 'public/data/psn' },
    fixture: { type: 'string' },
    config: { type: 'string', default: 'config/games.json' },
    'fallback-url': { type: 'string' },
  },
});

const outDir = args.out!;
const npsso = process.env.PSN_NPSSO?.trim() ?? '';

function scrub(text: string): string {
  return npsso ? text.split(npsso).join('***') : text;
}

async function writeData(titles: TitlesFile, games: GameTrophiesFile[]): Promise<void> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'titles.json'), JSON.stringify(titles));
  for (const game of games) {
    await writeFile(join(outDir, `${game.npCommunicationId}.json`), JSON.stringify(game));
  }
}

async function reportResult(result: 'ok' | SyncErrorKind): Promise<void> {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `result=${result}\n`);
}

/** Loads the data currently on the live site, so a failed sync does not wipe it. */
async function loadPrevious(baseUrl: string): Promise<{ titles: TitlesFile; games: GameTrophiesFile[] } | null> {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  try {
    const res = await fetch(`${base}data/psn/titles.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const titles = (await res.json()) as TitlesFile;
    const games: GameTrophiesFile[] = [];
    for (const g of titles.games) {
      if (!g.npCommunicationId) continue;
      const r = await fetch(`${base}data/psn/${g.npCommunicationId}.json`, { cache: 'no-store' });
      if (r.ok) games.push((await r.json()) as GameTrophiesFile);
    }
    return { titles, games };
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const config = JSON.parse(await readFile(args.config!, 'utf8')) as GamesConfig;
  const attemptedAt = new Date().toISOString();

  let errorKind: SyncErrorKind;
  let message: string;

  try {
    let client;
    if (args.fixture) {
      client = createFixtureClient(args.fixture);
    } else if (!npsso) {
      throw Object.assign(new Error('The PSN_NPSSO secret is not set.'), { kind: 'missing-token' });
    } else {
      client = await createPsnClient(npsso);
    }

    const result = await runSync(client, config);
    if (args.fixture) result.titles.fixture = true;
    await writeData(result.titles, result.games);

    const found = result.titles.games.filter((g) => g.npCommunicationId).length;
    console.log(`Synced ${found} of ${config.games.length} games${args.fixture ? ' (fixture data)' : ''}.`);
    for (const note of result.notes) console.log(`  ${note}`);
    await reportResult('ok');
    return;
  } catch (err) {
    // The fixture dry run must fail loudly in CI.
    if (args.fixture) throw err;
    const kind = (err as { kind?: SyncErrorKind }).kind;
    errorKind = kind ?? (err instanceof AuthError ? 'token-expired' : 'sync-failed');
    message = scrub((err as Error)?.message ?? String(err));
    console.error(`::error::Trophy sync failed (${errorKind}): ${message}`);
  }

  // The sync failed. Keep the last good data from the live site and record the error.
  const status = { ok: false, attemptedAt, error: errorKind, message };
  const previous = args['fallback-url'] ? await loadPrevious(args['fallback-url']) : null;
  if (previous) {
    console.log(`Kept the last good data from ${previous.titles.syncedAt ?? 'never'}.`);
    await writeData({ ...previous.titles, status }, previous.games);
  } else {
    console.log('No earlier data found. The site will show the games without trophy counts.');
    await writeData(
      {
        schemaVersion: 1,
        syncedAt: null,
        status,
        profile: { onlineId: config.psnId },
        games: config.games.map((g) => ({ slug: g.slug, name: g.name, match: 'not-found' })),
      },
      [],
    );
  }
  await reportResult(errorKind);
}

main().catch((err) => {
  console.error(scrub(String(err?.stack ?? err)));
  process.exit(1);
});
