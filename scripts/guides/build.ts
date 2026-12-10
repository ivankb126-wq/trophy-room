// Checks every guide and writes them for the app:
//   data/guides/index.json      one summary line per guide (loaded at start-up)
//   data/guides/<slug>.json     the full guide (loaded when the game is opened)
//
//   node scripts/guides/build.ts [--dir guides] [--out public/data/guides]
//        [--data public/data/psn] [--config config/games.json] [--strict] [--check-images]
//
// --strict: every guide's synced trophy list must be present (used after the real sync in CI).
// --check-images: test every picture URL (report only, never fails).

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Guide, GuideIndexFile } from '../../src/shared/guide-types.ts';
import type { GameTrophiesFile, TitlesFile } from '../../src/shared/psn-types.ts';
import type { GamesConfig } from '../sync/match.ts';
import { indexEntry, validateGuide } from './validate.ts';

const { values: args } = parseArgs({
  options: {
    dir: { type: 'string', default: 'guides' },
    out: { type: 'string', default: 'public/data/guides' },
    data: { type: 'string', default: 'public/data/psn' },
    config: { type: 'string', default: 'config/games.json' },
    strict: { type: 'boolean', default: false },
    'check-images': { type: 'boolean', default: false },
  },
});

async function checkImage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return `HTTP ${res.status}`;
    const type = res.headers.get('content-type') ?? '';
    if (type && !type.startsWith('image/')) return `not an image (${type})`;
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

async function main(): Promise<void> {
  const config = JSON.parse(await readFile(args.config!, 'utf8')) as GamesConfig;
  const pinned = new Map(config.games.map((g) => [g.slug, g.npCommunicationId ?? '']));
  // A game that is not pinned yet may still have been matched by name in the last sync.
  const titlesFile = join(args.data!, 'titles.json');
  const synced = new Map<string, string>();
  if (existsSync(titlesFile)) {
    const titles = JSON.parse(await readFile(titlesFile, 'utf8')) as TitlesFile;
    for (const g of titles.games) if (g.npCommunicationId) synced.set(g.slug, g.npCommunicationId);
  }

  const folders = existsSync(args.dir!)
    ? (await readdir(args.dir!, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

  const index: GuideIndexFile = { schemaVersion: 1, guides: [] };
  const guides: { slug: string; guide: Guide }[] = [];
  let failed = false;

  for (const slug of folders.sort()) {
    const path = join(args.dir!, slug, 'guide.json');
    if (!existsSync(path)) continue;
    let data: unknown;
    try {
      data = JSON.parse(await readFile(path, 'utf8'));
    } catch (err) {
      console.error(`::error file=${path}::Not valid JSON: ${(err as Error).message}`);
      failed = true;
      continue;
    }

    const npId = (data as Partial<Guide>).npCommunicationId || synced.get(slug) || '';
    const dataFile = join(args.data!, `${npId}.json`);
    let trophyIds: Set<number> | undefined;
    if (existsSync(dataFile)) {
      const trophies = JSON.parse(await readFile(dataFile, 'utf8')) as GameTrophiesFile;
      trophyIds = new Set(trophies.trophies.map((t) => t.id));
    } else if (args.strict) {
      // A new guide can arrive before the game's first sync. Publish it anyway; the ids are checked once the list is here.
      console.log(`::warning file=${path}::No synced trophy list for ${npId || slug} yet, so trophy ids are not checked until the game syncs.`);
    } else {
      console.log(`  ${slug}: no synced trophy list here, trophy ids not checked.`);
    }

    const report = validateGuide(data, { slug, pinnedId: pinned.has(slug) ? pinned.get(slug) : undefined, trophyIds });
    for (const w of report.warnings) console.log(`::warning file=${path}::${w}`);
    for (const e of report.errors) console.error(`::error file=${path}::${e}`);
    if (report.errors.length) {
      failed = true;
      continue;
    }
    const guide = data as Guide;
    guides.push({ slug, guide });
    index.guides.push(indexEntry(slug, guide));
  }

  if (failed) {
    console.error('Guide check failed. Fix the errors above.');
    process.exit(1);
  }

  await rm(args.out!, { recursive: true, force: true });
  await mkdir(args.out!, { recursive: true });
  await writeFile(join(args.out!, 'index.json'), JSON.stringify(index));
  for (const g of guides) await writeFile(join(args.out!, `${g.slug}.json`), JSON.stringify(g.guide));
  console.log(`Guides: ${guides.length} checked and written to ${args.out}.`);

  if (args['check-images']) {
    const urls = guides.flatMap((g) =>
      g.guide.sections.flatMap((s) => s.items.flatMap((i) => (i.images ?? []).map((img) => ({ slug: g.slug, item: i.id, url: img.url })))),
    );
    // Report per site: one blocked site would otherwise flood the log with one line per picture.
    // Each address once, a few at a time: big guides have well over a thousand pictures.
    const unique = [...new Set(urls.map((u) => u.url))];
    const problems = new Map<string, string | null>();
    let next = 0;
    const worker = async () => {
      while (next < unique.length) {
        const url = unique[next++]!;
        problems.set(url, await checkImage(url));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    const bySite = new Map<string, { total: number; broken: { item: string; url: string; problem: string }[] }>();
    for (const u of urls) {
      const site = new URL(u.url).hostname;
      const entry = bySite.get(site) ?? { total: 0, broken: [] };
      entry.total++;
      const problem = problems.get(u.url);
      if (problem) entry.broken.push({ item: `${u.slug}/${u.item}`, url: u.url, problem });
      bySite.set(site, entry);
    }
    for (const [site, e] of bySite) {
      if (!e.broken.length) {
        console.log(`Pictures from ${site}: all ${e.total} load.`);
        continue;
      }
      console.log(
        `::warning::Pictures from ${site}: ${e.broken.length} of ${e.total} do not load inside the app (${e.broken[0]!.problem}). The app shows "Open on ${site}" for those.`,
      );
      for (const b of e.broken.slice(0, 5)) console.log(`  ${b.item}: ${b.url} (${b.problem})`);
      if (e.broken.length > 5) console.log(`  ...and ${e.broken.length - 5} more.`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
