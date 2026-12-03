The trophy sync could not sign in to PlayStation Network. The PSN token (NPSSO) has expired. This happens about every two months.

The app still works and shows the last trophies that were synced.

**How to renew it (about 2 minutes, works on the iPhone):**

1. In Safari, go to https://www.playstation.com and sign in (if you are already signed in, sign out and in again).
2. In the same Safari tab, open https://ca.account.sony.com/api/v1/ssocookie
3. The page shows a short text like `{"npsso":"..."}`. Copy only the 64 characters between the last pair of quote marks.
4. Open https://github.com/ivankb126-wq/trophy-room/settings/secrets/actions
5. Tap the pencil next to **PSN_NPSSO**, paste the new value, and tap **Update secret**.
6. Open https://github.com/ivankb126-wq/trophy-room/actions/workflows/sync-trophies.yml and tap **Run workflow**.

When the next sync works, this issue closes by itself.

Never paste the token into a chat, an issue, or a file.
