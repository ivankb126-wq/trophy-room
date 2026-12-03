The trophy sync could not sign in to PlayStation Network. The PSN token (NPSSO) has expired. This happens about every two months.

The app still works and shows the last trophies that were synced.

**How to renew it (about 2 minutes, works on the iPhone):**

1. In any browser, go to https://www.playstation.com and sign in.
2. In the same browser, open https://ca.account.sony.com/api/v1/ssocookie
3. The page shows a short text like `{"npsso":"..."}`. Copy all of it; the sync picks out the token by itself. Do not sign out of playstation.com afterwards, because that cancels the token.
4. Open https://github.com/ivankb126-wq/trophy-room/settings/secrets/actions
5. Tap the pencil next to **PSN_NPSSO**, paste the new value, and tap **Update secret**.
6. Open https://github.com/ivankb126-wq/trophy-room/actions/workflows/sync-trophies.yml and tap **Run workflow**.

When the next sync works, this issue closes by itself.

Never paste the token into a chat, an issue, or a file.
