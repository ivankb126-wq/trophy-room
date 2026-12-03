# Guides

One folder per game, named after the game's `slug` in `config/games.json`, with a `guide.json` inside:

```
guides/mafia-the-old-country/guide.json
```

The format is described by `guide.schema.json` (and `src/shared/guide-types.ts`). The checks in CI make sure that:

- the file matches the schema;
- every `id` is unique and made of lower case letters, numbers and dashes. **Never rename an id**: ticks on the phone are saved by id;
- `npCommunicationId` matches the game in `config/games.json`;
- every `trophyIds` number exists in the game's synced trophy list;
- picture links load without a referrer (only reported; the app shows "Open on site" when one does not load).

## Content rules

- Locations come from Ivan's details or from well-known guide sites and videos, cross-checked against the trophy list. Never guess a location: set `"locationConfirmed": false` and say so to Ivan.
- Descriptions are written in our own words. Pictures are linked by URL with `credit` and `sourcePage`; they are never copied into this repo.
- Every page and video used goes into `sources`.

## Asking for a guide

Tell Claude which game, and either send your own details (text, links, screenshots) or ask it to research the game.

## Trying the screens locally

`npm run dev:demo` runs the app on made-up trophy data with the demo guide in `fixtures/guides`.
