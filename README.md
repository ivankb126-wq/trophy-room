# Trophy Room

A personal PlayStation trophy tracker and guide app for **Bistry_**. It shows which trophies are earned and which are missing for each tracked game, and (from milestone 3) a guide for the missing ones. It is a web app installed on the iPhone home screen.

- **Live site:** https://ivankb126-wq.github.io/trophy-room/
- **Sync now:** [Actions, Sync trophies and deploy](https://github.com/ivankb126-wq/trophy-room/actions/workflows/sync-trophies.yml), then tap **Run workflow**.

## How it works

- Static site (Vite, TypeScript, Preact), hosted on GitHub Pages. No server, no accounts.
- `scripts/sync` signs in to PlayStation Network with the `PSN_NPSSO` secret (through the [psn-api](https://github.com/achievements-app/psn-api) package) and writes `data/psn/titles.json` plus one `data/psn/<npCommunicationId>.json` per game. These files go into the Pages build only; they are never committed.
- `.github/workflows/sync-trophies.yml` runs at about 06:00 and 18:00 Zagreb time, on every push to `main`, and from the **Run workflow** button. It checks the code, syncs, builds and deploys.
- If the sync fails, the site keeps the last good data and shows a banner. If the token has expired, the workflow also opens a **PSN token expired** issue with renewal steps, and closes it after the next good sync.

## Tracked games

`config/games.json` lists the games. `slug` must never change. A game is linked to its PSN trophy list by `npCommunicationId` when set, otherwise by name (plus `aliases` and `platform`). The sync log prints `pin:` lines with the ids it found, so they can be written into the config.

## Development

```
npm install
npm run sync:fixture   # made-up trophy data, no token needed
npm run dev
npm run check          # lint, type check, tests, sync dry run
```
