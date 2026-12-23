// Forgiving search: Ivan dictates, so "assassins creed 3", "astrobot", "gta" and "escape hach" must all work.

/** Lower case, no accents, only letters and numbers: "Čakovec Café!" -> "cakovec cafe", "Assassin's" -> "assassins". */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘`´]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// "Mafia III", "mafia three" and "mafia 3" are the same. Single letters (I, V, X) stay letters.
const NUMBERS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12',
  twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90',
};

const split = (s: string) => normalizeText(s).split(' ').filter(Boolean);

/** Text made ready for searching. Only the name forgives missing spaces and typing mistakes. */
export interface Searchable {
  name: string[];
  all: string[];
}

export function searchable(name: string, rest = ''): Searchable {
  const nameWords = split(name);
  return { name: nameWords, all: [...nameWords, ...split(rest)] };
}

function hits(token: string, word: string): boolean {
  // A single digit must start the number: "2" finds "2" and "20", not "12".
  const test = (t: string, w: string) => (/^\d$/.test(w) ? t.startsWith(w) : t.includes(w));
  const num = NUMBERS[word];
  const tokenNum = NUMBERS[token];
  return test(token, word) || (num !== undefined && test(token, num)) || (tokenNum !== undefined && tokenNum === (num ?? word));
}

/** "watchdogs" for "Watch Dogs": the word starts at one token and runs into the next ones. */
function hitsJoined(tokens: string[], word: string): boolean {
  if (word.length < 4) return false;
  return tokens.some((t, i) => t.length < word.length && word.startsWith(t) && tokens.slice(i, i + 5).join('').startsWith(word));
}

/** True when `a` becomes `b` with at most `max` wrong, missing or extra letters. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return false;
    row = next;
  }
  return row[b.length]! <= max;
}

function hitsLoosely(tokens: string[], word: string): boolean {
  if (word.length < 4 || /\d/.test(word)) return false;
  const max = word.length >= 8 ? 2 : 1;
  return tokens.some((t) => t[0] === word[0] && [word.length - 1, word.length, word.length + 1, t.length].some((n) => within(word, t.slice(0, n), max)));
}

const finds = (s: Searchable, word: string, loose: boolean) =>
  s.all.some((t) => hits(t, word)) || hitsJoined(s.name, word) || (loose && hitsLoosely(s.name, word));

/** True when every word of the query appears somewhere in the text, in any order. */
export function matches(haystack: string, query: string, loose = false): boolean {
  const words = split(query);
  const s = searchable(haystack);
  return words.length > 0 && words.every((w) => finds(s, w, loose));
}

/** "Grand Theft Auto VI" -> "gta", "The Outer Worlds 2" -> "tow". */
const initials = (name: string[]) => name.filter((w) => !/\d/.test(w) && !NUMBERS[w]).map((w) => w[0]).join('');

const SMALL = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'to', 'game']);

function findsGame(game: Searchable, word: string, loose: boolean): boolean {
  return finds(game, word, loose) || (/^[a-z]{2,6}$/.test(word) && initials(game.name).startsWith(word));
}

/** Query words for a game name: "gta6" -> gta, 6. Small words are left out ("the last of us" -> last, us). */
function gameWords(query: string): string[] {
  const words = split(normalizeText(query).replace(/([a-z])(\d)/g, '$1 $2'));
  const big = words.filter((w) => !SMALL.has(w));
  return big.length ? big : words;
}

/**
 * The games a query means. Exact words first, then small typing mistakes, then the games that
 * share the most words with it ("plague tail" -> A Plague Tale: Requiem).
 */
export function findGames<T extends { name: string }>(games: T[], query: string, guess = true): T[] {
  const words = gameWords(query);
  if (!words.length) return [];
  const list = games.map((game) => ({ game, s: searchable(game.name) }));
  for (const loose of [false, true]) {
    const found = list.filter(({ s }) => words.every((w) => findsGame(s, w, loose)));
    if (found.length) return found.map((x) => x.game);
  }
  if (!guess) return [];
  const long = words.filter((w) => w.length >= 4);
  const scored = list.map(({ game, s }) => ({ game, n: long.filter((w) => findsGame(s, w, true)).length }));
  const best = Math.max(0, ...scored.map((x) => x.n));
  return best ? scored.filter((x) => x.n === best).map((x) => x.game) : [];
}

/**
 * Search inside a game: every word must be in the text, or in the game's name as long as at least
 * one other word is not ("pragmata safe box 12" finds Safe Box 12 of Pragmata).
 */
export function matchesInGame(text: Searchable, game: Searchable, query: string, loose = false): boolean {
  const words = split(query);
  if (!words.length) return false;
  if (words.every((w) => finds(text, w, loose))) return true;
  const own = words.filter((w) => !findsGame(game, w, loose));
  return own.length > 0 && own.length < words.length && own.every((w) => finds(text, w, loose));
}
