// Guide registry. Guides arrive in milestone 3 (format) and 4 (first guide, Mafia: The Old Country).
// Until then no game has a guide, and the app shows "no guide yet" everywhere.

export interface GuideSummary {
  slug: string;
  /** Trophy ids the guide marks as missable. */
  missableTrophyIds: number[];
  missableCount: number;
}

const GUIDES: Record<string, GuideSummary> = {};

export function guideFor(slug: string): GuideSummary | undefined {
  return GUIDES[slug];
}
