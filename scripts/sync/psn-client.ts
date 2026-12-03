import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  getTitleTrophies,
  getTitleTrophyGroups,
  getUserPlayedGames,
  getUserTitles,
  getUserTrophiesEarnedForTitle,
  getUserTrophiesForSpecificTitle,
  getUserTrophyProfileSummary,
  type AuthorizationPayload,
  type TitleThinTrophy,
  type TrophyTitle,
  type UserThinTrophy,
} from 'psn-api';
import { AuthError, type NpServiceName, type PlayedGame, type PsnClient } from './client.ts';

const ME = 'me';

async function withRetry<T>(label: string, fn: () => Promise<T>, tries = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < tries) await new Promise((r) => setTimeout(r, 1000 * attempt * attempt));
    }
  }
  throw new Error(`${label}: ${(lastError as Error)?.message ?? String(lastError)}`);
}

/** psn-api returns error bodies instead of throwing for some calls. */
function assertNoApiError(label: string, body: unknown): void {
  const error = (body as { error?: { message?: string; code?: number } } | null)?.error;
  if (error) throw new Error(`${label}: PSN error ${error.code ?? ''} ${error.message ?? ''}`.trim());
}

/** Signs in with the NPSSO token and returns a client for Ivan's account. */
export async function createPsnClient(npsso: string): Promise<PsnClient> {
  let auth: AuthorizationPayload;
  try {
    const accessCode = await exchangeNpssoForAccessCode(npsso);
    const tokens = await exchangeAccessCodeForAuthTokens(accessCode);
    auth = { accessToken: tokens.accessToken };
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    // A network failure is not an expired token.
    if (/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(message)) {
      throw new Error(`Could not reach Sony to sign in: ${message}`, { cause: err });
    }
    throw new AuthError('Sony did not accept the NPSSO token (it has probably expired).', { cause: err });
  }

  return {
    async getUserTitles() {
      const all: TrophyTitle[] = [];
      let offset = 0;
      for (;;) {
        const page = await withRetry('getUserTitles', () => getUserTitles(auth, ME, { limit: 800, offset }));
        assertNoApiError('getUserTitles', page);
        all.push(...page.trophyTitles);
        if (page.nextOffset === undefined || page.nextOffset <= offset) break;
        offset = page.nextOffset;
      }
      return all;
    },

    async getPlayedGames() {
      const all: PlayedGame[] = [];
      let offset = 0;
      for (;;) {
        const page = await withRetry('getUserPlayedGames', () =>
          getUserPlayedGames(auth, ME, { limit: 200, offset }),
        );
        assertNoApiError('getUserPlayedGames', page);
        for (const t of page.titles) {
          all.push({
            titleId: t.titleId,
            name: t.name,
            imageUrl: t.imageUrl || t.concept?.media?.images?.[0]?.url,
            lastPlayedDateTime: t.lastPlayedDateTime,
          });
        }
        if (!page.nextOffset || page.nextOffset <= offset || page.titles.length === 0) break;
        offset = page.nextOffset;
      }
      return all;
    },

    async mapTitleIds(titleIds) {
      const map = new Map<string, string[]>();
      const unique = [...new Set(titleIds)];
      // Sony accepts at most 5 title ids per request.
      for (let i = 0; i < unique.length; i += 5) {
        const batch = unique.slice(i, i + 5);
        const res = await withRetry('getUserTrophiesForSpecificTitle', () =>
          getUserTrophiesForSpecificTitle(auth, ME, { npTitleIds: batch.join(',') }),
        );
        assertNoApiError('getUserTrophiesForSpecificTitle', res);
        for (const entry of res.titles ?? []) {
          map.set(entry.npTitleId, entry.trophyTitles.map((t) => t.npCommunicationId));
        }
      }
      return map;
    },

    async getProfileSummary() {
      const res = await withRetry('getUserTrophyProfileSummary', () => getUserTrophyProfileSummary(auth, ME));
      assertNoApiError('getUserTrophyProfileSummary', res);
      return { trophyLevel: Number(res.trophyLevel) || undefined, earned: res.earnedTrophies };
    },

    async getTrophyGroups(id: string, service: NpServiceName) {
      const res = await withRetry(`getTitleTrophyGroups ${id}`, () =>
        getTitleTrophyGroups(auth, id, { npServiceName: service }),
      );
      assertNoApiError(`getTitleTrophyGroups ${id}`, res);
      return res;
    },

    async getTitleTrophies(id: string, service: NpServiceName) {
      const all: TitleThinTrophy[] = [];
      let offset = 0;
      for (;;) {
        const page = await withRetry(`getTitleTrophies ${id}`, () =>
          getTitleTrophies(auth, id, 'all', { npServiceName: service, limit: 800, offset }),
        );
        assertNoApiError(`getTitleTrophies ${id}`, page);
        all.push(...page.trophies);
        if (page.nextOffset === undefined || page.nextOffset <= offset) break;
        offset = page.nextOffset;
      }
      return all;
    },

    async getEarnedTrophies(id: string, service: NpServiceName) {
      const all: UserThinTrophy[] = [];
      let offset = 0;
      for (;;) {
        const page = await withRetry(`getUserTrophiesEarnedForTitle ${id}`, () =>
          getUserTrophiesEarnedForTitle(auth, ME, id, 'all', { npServiceName: service, limit: 800, offset }),
        );
        assertNoApiError(`getUserTrophiesEarnedForTitle ${id}`, page);
        all.push(...page.trophies);
        if (page.nextOffset === undefined || page.nextOffset <= offset) break;
        offset = page.nextOffset;
      }
      return all;
    },
  };
}
