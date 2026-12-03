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

/**
 * Accepts the token as pasted: the bare 64 characters, or the whole
 * {"npsso":"..."} text from Sony's page, with any spaces or line breaks.
 */
export function cleanNpsso(raw: string): string {
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9]{64}$/.test(trimmed)) return trimmed;
  const fromJson = /"npsso"\s*:\s*"([A-Za-z0-9]{64})"/.exec(trimmed);
  if (fromJson) return fromJson[1]!;
  const runs = trimmed.match(/(?<![A-Za-z0-9])[A-Za-z0-9]{64}(?![A-Za-z0-9])/g);
  return runs?.length === 1 ? runs[0]! : trimmed;
}

/**
 * Describes what is wrong with a token, without ever printing it:
 * its shape (length, stray quote marks) and what Sony answered.
 */
export function describeTokenShape(npsso: string): string | null {
  if (/^[A-Za-z0-9]{64}$/.test(npsso)) return null;
  const problems: string[] = [`it has ${npsso.length} characters instead of 64`];
  if (/["{}:]/.test(npsso)) problems.push('it contains quote marks or { } : (copy only the value between the last pair of quote marks)');
  if (/\s/.test(npsso)) problems.push('it contains spaces or line breaks');
  return `The PSN_NPSSO secret does not look like a token: ${problems.join('; ')}.`;
}

async function askSonyWhy(npsso: string): Promise<string> {
  try {
    const params = new URLSearchParams({
      access_type: 'offline',
      client_id: '09515159-7237-4370-9b40-3806e67c0891',
      redirect_uri: 'com.scee.psxandroid.scecompcall://redirect',
      response_type: 'code',
      scope: 'psn:mobile.v2.core psn:clientapp',
    });
    const res = await fetch(`https://ca.account.sony.com/api/authz/v3/oauth/authorize?${params}`, {
      headers: { Cookie: `npsso=${npsso}` },
      redirect: 'manual',
    });
    const location = res.headers.get('location') ?? '';
    const error = location.includes('?') ? new URLSearchParams(location.split('?')[1]).get('error') : null;
    if (error === 'login_required') return 'Sony says the token is not signed in (expired, or cancelled by signing out of playstation.com after copying it).';
    if (error) return `Sony answered with error "${error}" (HTTP ${res.status}).`;
    if (res.status === 403 || res.status === 429) return `Sony refused the request with HTTP ${res.status}; it may be blocking GitHub's servers.`;
    return `Sony answered HTTP ${res.status} without a sign-in code.`;
  } catch (err) {
    return `Could not ask Sony: ${(err as Error).message}`;
  }
}

/** Signs in with the NPSSO token and returns a client for Ivan's account. */
export async function createPsnClient(rawNpsso: string): Promise<PsnClient> {
  const npsso = cleanNpsso(rawNpsso);
  const shapeProblem = describeTokenShape(npsso);
  if (shapeProblem) throw new AuthError(shapeProblem);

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
    throw new AuthError(`Sony did not accept the NPSSO token. ${await askSonyWhy(npsso)}`, { cause: err });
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
