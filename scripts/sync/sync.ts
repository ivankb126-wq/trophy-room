import type { TrophyCounts, TrophyTitle } from 'psn-api';
import type {
  GameTrophiesFile,
  GradeCounts,
  TitlesFile,
  TrackedGame,
  TrophyInfo,
} from '../../src/shared/psn-types.ts';
import type { NpServiceName, PlayedGame, PsnClient } from './client.ts';
import { resolveGame, type GamesConfig } from './match.ts';

export interface SyncResult {
  titles: TitlesFile;
  games: GameTrophiesFile[];
  /** Plain-text notes for the Action log (unmatched games, ids to pin). */
  notes: string[];
}

function counts(c: TrophyCounts): GradeCounts {
  return { platinum: c.platinum, gold: c.gold, silver: c.silver, bronze: c.bronze };
}

function newestPlayed(games: PlayedGame[]): PlayedGame | undefined {
  return [...games].sort((a, b) => (b.lastPlayedDateTime ?? '').localeCompare(a.lastPlayedDateTime ?? ''))[0];
}

async function fetchGameTrophies(
  client: PsnClient,
  title: TrophyTitle,
  syncedAt: string,
): Promise<GameTrophiesFile> {
  const id = title.npCommunicationId;
  const service = title.npServiceName as NpServiceName;
  const [groups, defs, earned] = await Promise.all([
    client.getTrophyGroups(id, service),
    client.getTitleTrophies(id, service),
    client.getEarnedTrophies(id, service),
  ]);
  const earnedById = new Map(earned.map((t) => [t.trophyId, t]));

  const trophies: TrophyInfo[] = defs.map((d) => {
    const e = earnedById.get(d.trophyId);
    const rarity = e?.trophyEarnedRate ? Number.parseFloat(e.trophyEarnedRate) : undefined;
    const target = e?.trophyProgressTargetValue ? Number.parseInt(e.trophyProgressTargetValue, 10) : undefined;
    return {
      id: d.trophyId,
      groupId: d.trophyGroupId ?? 'default',
      name: d.trophyName ?? '',
      detail: d.trophyDetail ?? '',
      grade: d.trophyType,
      hidden: d.trophyHidden,
      iconUrl: d.trophyIconUrl,
      earned: Boolean(e?.earned),
      earnedAt: e?.earned ? e.earnedDateTime : undefined,
      rarity: Number.isFinite(rarity) ? rarity : undefined,
      progressTarget: Number.isFinite(target) ? target : undefined,
    };
  });

  return {
    schemaVersion: 1,
    npCommunicationId: id,
    name: title.trophyTitleName,
    platform: title.trophyTitlePlatform,
    syncedAt,
    groups: groups.trophyGroups.map((g) => ({
      id: g.trophyGroupId,
      name: g.trophyGroupName,
      iconUrl: g.trophyGroupIconUrl,
      defined: counts(g.definedTrophies),
    })),
    trophies,
  };
}

/** Runs one full sync: matches the tracked games and downloads their trophy lists. */
export async function runSync(
  client: PsnClient,
  config: GamesConfig,
  now: Date = new Date(),
): Promise<SyncResult> {
  const syncedAt = now.toISOString();
  const notes: string[] = [];

  const [titles, played, profile] = await Promise.all([
    client.getUserTitles(),
    client.getPlayedGames(),
    client.getProfileSummary(),
  ]);

  // Link played games (cover art, last played) to trophy lists by title id, not by name.
  let playedByList = new Map<string, PlayedGame[]>();
  try {
    const map = await client.mapTitleIds(played.map((p) => p.titleId));
    playedByList = new Map();
    for (const game of played) {
      for (const listId of map.get(game.titleId) ?? []) {
        playedByList.set(listId, [...(playedByList.get(listId) ?? []), game]);
      }
    }
  } catch (err) {
    notes.push(`Could not load cover art and last played dates: ${(err as Error).message}`);
  }

  const tracked: TrackedGame[] = [];
  const gameFiles: GameTrophiesFile[] = [];

  for (const game of config.games) {
    const res = resolveGame(game, titles);
    const candidates = res.candidates?.map((c) => ({
      npCommunicationId: c.npCommunicationId,
      name: c.trophyTitleName,
      platform: c.trophyTitlePlatform,
    }));

    if (!res.title) {
      tracked.push({ slug: game.slug, name: game.name, match: res.match, candidates });
      notes.push(
        `NOT FOUND: ${game.name}` +
          (candidates?.length
            ? ` (similar: ${candidates.map((c) => `${c.name} [${c.platform}] ${c.npCommunicationId}`).join('; ')})`
            : ''),
      );
      continue;
    }

    const t = res.title;
    if (res.match === 'ambiguous') {
      notes.push(
        `AMBIGUOUS: ${game.name} matched ${candidates?.length} lists, picked ${t.npCommunicationId} [${t.trophyTitlePlatform}]. Pin the right id in config/games.json.`,
      );
    }
    if (res.match !== 'pinned') {
      notes.push(`pin: "${game.slug}" -> "${t.npCommunicationId}" (${t.trophyTitleName} [${t.trophyTitlePlatform}])`);
    }

    const playedEntry = newestPlayed(playedByList.get(t.npCommunicationId) ?? []);
    const file = await fetchGameTrophies(client, t, syncedAt);
    gameFiles.push(file);
    tracked.push({
      slug: game.slug,
      name: game.name,
      match: res.match,
      candidates: res.match === 'ambiguous' ? candidates : undefined,
      npCommunicationId: t.npCommunicationId,
      psnName: t.trophyTitleName,
      platform: t.trophyTitlePlatform,
      iconUrl: t.trophyTitleIconUrl,
      coverUrl: playedEntry?.imageUrl,
      defined: counts(t.definedTrophies),
      earned: counts(t.earnedTrophies),
      progress: t.progress,
      lastTrophyAt: t.lastUpdatedDateTime,
      lastPlayedAt: playedEntry?.lastPlayedDateTime,
      hasTrophyGroups: t.hasTrophyGroups,
      earnedIds: file.trophies.filter((x) => x.earned).map((x) => x.id),
    });
  }

  return {
    titles: {
      schemaVersion: 1,
      syncedAt,
      status: { ok: true, attemptedAt: syncedAt },
      profile: {
        onlineId: config.psnId,
        trophyLevel: profile.trophyLevel,
        earned: profile.earned ? counts(profile.earned) : undefined,
      },
      games: tracked,
    },
    games: gameFiles,
    notes,
  };
}
