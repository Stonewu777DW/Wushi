# Klore

Where a friend group's lore is kept: a shared timeline of big events and small moments, quotes, a Hall of Fame and yearly awards. Wushi, the group's betting game with its own coin, is one tab inside it. Expo (React Native) + TypeScript, Supabase for auth and Postgres.

## Setup

1. Create a Supabase project. Under Authentication > Sign In / Providers > Email, turn off "Confirm email" and set the minimum password length to 8 (the app also asks for a special character). Accounts are username + password; the app maps each username to a placeholder email that never receives mail.
2. Run `supabase/migrations/*.sql` in order (SQL editor, or `supabase db push`). `0002` creates the public `avatars` storage bucket.
3. `cp .env.example .env` (it already points at the shared Supabase project).
4. `npm install && npx expo start`

## Working on Klore

- `dev/local/` runs the whole app against a throwaway local database with demo data, and takes screenshots. Use it to check every change.
- **Look:** each group has its own (`groups.theme`, `src/lib/theme.ts`). Use `colors.accent` and friends from `src/lib/ui.ts`, never a hex value; on web they are CSS variables that follow the active group. Coins are `<WuCoin />`, and their name is `useGroupTheme().coinName`.
- **Lore rows and dates:** `src/lib/klore.ts`. **People:** `useMembers()` in `src/lib/members.ts`. **Photos and videos:** `src/lib/media.ts`, the only file that knows where files are stored.
- **Rules** (who can add, vote, reveal) live in `supabase/migrations/0015_klore.sql`, checked by `dev/local/klore.test.sql`.
- **Demo data:** add to your feature's section in `supabase/demo/demo-data.sql`. Pictures for it are in `public/demo/`.

## Web link

`.github/workflows/deploy-web.yml` deploys the web build to Expo Hosting (needs the `EXPO_TOKEN` repo secret). Each pull request gets a preview link, shown in the "Deploy web" job summary; merging to `main` updates https://wushi.expo.app, the link to share with friends.

### Install on a phone

The web build is an installable app (no app store): `public/manifest.json` + `public/index.html` (Apple home-screen tags). Friends open https://wushi.expo.app in Safari (iPhone) or Chrome (Android) and use "Add to Home Screen"; the start screen shows how.

`.github/workflows/keep-alive.yml` reads the database every 3 days so the free-tier Supabase project never pauses (a paused project shows "Failed to fetch" in the app).

### Reset a password

Everyone writes their own secret question and answer after sign up. "Forgot password?" on the sign-in screen asks it; the owner then says yes on a device where they are signed in, or the reset opens after 24 hours. Five wrong answers lock it for a day. The question can be changed from the profile, with the password. The email or phone from sign up is only stored for now (`recovery_contacts`, unverified): nothing uses it yet.

For someone who forgot the answer too: in the Supabase SQL editor, replace both values and run:

```sql
update auth.users
set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf'))
where email = lower('username') || '@users.wushi.app';
```

### Backups

`.github/workflows/backup.yml` copies the database (accounts included), photos and videos every Monday, encrypts the copy and keeps the newest 8 as releases of this repo. It refuses to run while the repo is public. Setup: add the repo secret `BACKUP_PASSPHRASE` (20+ characters) and keep the same value in a password manager, because without it no backup can be opened. It also uses `SUPABASE_ACCESS_TOKEN` (below).

To restore into a new, empty Supabase project:

1. Run `supabase/migrations/*.sql` in order. Use the migrations from the time of the backup, and don't run the demo data.
2. Download the backup from Releases and open it (it asks for the passphrase): `gpg -d backup-<date>.tar.gz.gpg | tar xz`
3. Load the data: `psql "<session pooler connection string>" -v ON_ERROR_STOP=1 -1 -f backup/data.sql`
4. Put the files back. The upload guesses each file's type and the buckets refuse a wrong guess, so first run `update storage.buckets set allowed_mime_types = null;` and afterwards the two `update storage.buckets` statements from migration `0017`: `for b in avatars lore; do supabase storage cp --experimental --remote=<project ref> -r "backup/files/$b" ss:///; done`
5. Redo the parts kept outside the database copy: the Vault secrets and cron jobs below, and the edge functions. Profile and group picture links still name the old project, so replace its address in `profiles.avatar_url` and `groups.icon_url`.

### Sports lines and auto-settlement

The app is the house for sports bets on NFL, NBA, MLB and NHL. `supabase/functions/sync-sports` pulls games and lines (moneyline, spread, total; DraftKings when listed) and final scores from [The Odds API](https://the-odds-api.com), then settles open bets. To add a league, add its Odds API key to `SPORTS` in `src/lib/sports.ts` and in the function (leagues that can draw, like soccer, need a `draw` outcome first).

1. Add three repo secrets: `ODDS_API_KEY`, `SUPABASE_ACCESS_TOKEN` and `CRON_SECRET` (any random string, e.g. `openssl rand -hex 16`). Then run the "Deploy sync-sports" workflow once (it also reruns when the function changes on `main`). Manual equivalent (the cron call authenticates with `CRON_SECRET`, not a JWT):
   ```sh
   supabase secrets set ODDS_API_KEY=... CRON_SECRET=$(openssl rand -hex 16)
   supabase functions deploy sync-sports --no-verify-jwt
   ```
2. Enable the `pg_cron` and `pg_net` extensions, store the URL and secret in Vault, and schedule both modes:
   ```sql
   select vault.create_secret('https://dyqqwhckqarqnxeyjyss.supabase.co', 'project_url');
   select vault.create_secret('<same value as the CRON_SECRET repo secret>', 'cron_secret');
   select cron.schedule('sync-sports-odds', '0 14 * * *', $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync-sports?mode=odds',
       headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
     );
   $$);
   select cron.schedule('sync-sports-scores', '15 * * * *', $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/sync-sports?mode=scores',
       headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
     );
   $$);
   ```
   - `mode=odds` (daily) pulls games and lines (3 credits per league) on a fixed UTC schedule: NFL Tue, Thu and Sun, CFB Wed and Fri, NBA, NCAAB, MLB and NHL every other day. Only in-season leagues (free `/sports` check), with no cap on leagues (the schedule and the credit guard are the limits). Lines cost about 200 credits a month in December (NFL 39, CFB 26, NBA/NCAAB/NHL 45 each) and about 180 in April (NBA, MLB, NHL 45 each, NCAAB ~15). Props and special events (planned) get the rest of the 500: baseline 400, flex 40, safety 40, buffer 20.
   - Credit guard: every Odds API response's `x-requests-remaining` is logged and returned as `creditsRemaining`. Routine pulls stop at 100 remaining, the open-bet score fallback at 20, and nothing spends below 20. The Odds API has no endpoint for the billing reset date, so the guard goes by credits left, which resets by itself.
   - Player props (`player_pass_yds`, `player_pass_tds`, `player_rush_yds`, `player_reception_yds`, `player_field_goals`, `player_pass_interceptions`, `player_anytime_td`) are pulled once per game, within 24 hours of kickoff, from `/events/{id}/odds` (1 credit per market returned, at most 7 per game). Games: every NFL game not on a Sunday (Thursday, Saturday, Monday, Thanksgiving, Christmas, any weekday) plus Sunday games kicking off 7pm ET or later (America/New_York), CFB playoff games (found from ESPN's game label), and the hand-kept `PROP_PICKS` list in sync-sports (one Sunday-afternoon Game of the Week per week, entered as the two team names; a week with no entry gets its first Sunday 4pm/4:25pm ET game automatically, and the pick is logged). About 14 NFL games a month in December (a few more when Saturday games or holidays fall in), so roughly 100 to 130 credits, plus up to ~7 per CFB playoff game. Props are flex spending: they stop when 67 or fewer credits remain. Results come from the free ESPN box score in `mode=scores`; `settle_prop_bets` pays them. A player with no stat line 24 hours after the game is refunded, and names that did not match are returned as `unmatchedProps`.
   - `mode=scores` (hourly) reads final scores from ESPN's free, unofficial scoreboard feed, only for games with open bets that started over 4 hours ago, then settles bets. It costs no Odds API credits and does nothing when there is nothing to settle. Games ESPN can't match are returned as `unmatched` in the response.
   - If ESPN hasn't settled a game 12 hours after kickoff, the next daily run falls back to The Odds API scores (2 credits per league with stuck games).
   - A bet locks the line it was placed at, so stale lines are the house's risk.

### Notifications

- The bell shows to-dos worked out live (open votes, bets waiting on you) and rows of `notices`, which database triggers write (migration `0015`). `notify_due()` adds the reminders that depend on time (vote, settle a closed bet, last day for bracket picks, month's winner); pg_cron runs it hourly from 16:00 to 23:00 UTC.
- Every new notice except look changes also goes to phones: `wake_send_push` calls `supabase/functions/send-push`, which sends one message per phone and group.
- Setup: run `0015`, then the "Deploy send-push" workflow (it also runs when the function reaches `main`). It uses the same repo secrets, extensions and Vault secrets as sync-sports, and makes the VAPID keys itself on the first run. Never replace those keys: every phone would have to turn notifications on again.
- Until that is done the app hides everything about phone notifications. iPhones need Klore on the home screen (iOS 16.4 or later).

## How coins work

- WuCoins are per group: each group is its own league and everyone starts with `starting_coins`.
- Balances are never stored. `ledger_entries` records every coin movement and `group_balances` sums it.
- Clients cannot write groups, memberships or ledger rows directly (RLS). They go through `create_group` / `join_group` and `place_sports_bet`.
- A sports bet locks the line it was placed at and closes at kickoff. Wins pay stake plus profit at American odds (rounded down), pushes refund the stake.

## Layout

- `src/app/` — screens (Expo Router)
- `src/lib/` — Supabase client, session, shared types and styles
- `supabase/migrations/` — schema, RLS and database functions

## Leaderboards and awards

- Each group has a monthly and a yearly leaderboard ranked by net WuCoins won on bets settled in that period (`period_standings`). A bet counts in the period it settles, so stakes and payouts never split across months.
- `awards` lists the winner of every finished month (🏅) and year (🏆). Ties share the award; a winner must finish positive. Awards are derived from the ledger, so nothing needs to run at month end.
- Periods use the database clock (UTC).
