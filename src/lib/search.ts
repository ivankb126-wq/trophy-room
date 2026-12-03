/** Lower case, no accents, only letters and numbers: "Čakovec Café!" -> "cakovec cafe". */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True when every word of the query appears somewhere in the text, in any order. */
export function matches(haystack: string, query: string): boolean {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (!words.length) return false;
  const text = normalizeText(haystack);
  return words.every((w) => text.includes(w));
}
