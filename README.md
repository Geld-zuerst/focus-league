# Focus League

An anonymous focus timer with a daily and weekly leaderboard: consistency and healthy
competition without turning it into a social network.

Made by [Utkarsh](https://github.com/imutkarshh07).

Start the clock only for work that moves your goals: competitive programming, open source
and GSoC, your own AI/ML tracks, and anything else that genuinely moves you forward.
Assignments, event planning and busy work do not count.

Live app: <https://focus-league-app.vercel.app>

## What it does

- **No accounts.** A random device id lives in `localStorage`. Clearing site data gives you
  a fresh identity.
- **Anonymous board.** Everyone shows up as `Anon K7QF`. You see your own row marked, and
  nothing about anyone else.
- **Daily and weekly views.** Day and week boundaries are Asia/Kolkata (Monday week start).
- **Server-timed.** The browser never reports a duration. `POST /api/start` stamps the
  server time, `POST /api/stop` computes the elapsed seconds, so editing the page or the
  clock does nothing.

## Honesty rules

- Sessions under 60 seconds are discarded.
- A single session is capped at 4 hours.
- A running session sends a heartbeat every 25 seconds and is credited only up to its last beat.
  If the tab is closed, the browser is force-stopped or the phone dies, the session is saved at
  that last beat instead of being lost, and the log marks it as ended by itself.
- Switching tabs or apps does not end a session. A hidden tab tells the server it is hidden, so
  the server stops treating silence as death and keeps the session open (up to the 4 hour cap);
  coming back proves the device was alive, so the hidden stretch counts. A device that dies
  never comes back, so the time after its last beat is still never counted.
- A device can count at most 12 hours per day and 24 sessions per day.
- New devices per network are capped at 40 per day, so one person cannot flood the board while
  a shared campus network still lets a whole floor of people in.
- Only `ended` sessions with counted time appear on the board.

## Pages

| Route | Page |
| --- | --- |
| `/` | Timer, today's quick stats and the top of today's board |
| `/leaderboard` | Full board, today or this week (`?period=week`) |
| `/stats` | Your totals, streak, best day, Mon–Sun chart, day/week grouped sessions |
| `/about` | Why it exists, what counts as focus, how it is built |

Mobile uses a bottom tab bar; wide screens get the top nav. Every page is a real
document (clean URLs on Vercel), so links, back button and refreshes all work.

## Design

Warm charcoal surfaces, one amber accent, and a coral tone reserved for a live session. Inter for
interface text, JetBrains Mono for numbers (tabular figures everywhere so digits never
jitter). Both fonts are self-hosted in `fonts/` (Inter and JetBrains Mono, SIL Open Font License 1.1)
so no third-party stylesheet blocks the first paint. The timer page leads with the clock: a huge tabular readout, a minute rail under it,
and a single button that turns coral while a session runs. The board is ranked rows with a
proportional bar and your own row marked; stats has a real seven-day bar chart with a value
axis. Mobile gets a floating three-tab bar, wide screens a segmented pill nav with icons.
Skeleton rows cover the first load, and the toast matches the surfaces.

## Stack

- Static frontend: the four `.html` pages, `styles.css`, and `js/` (no build step, no framework).
- API: Vercel serverless functions in `api/`, Node 20, `pg` against Postgres.
- Database: Supabase Postgres (`db/schema.sql`), direct connection over the pooler.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/start` | Start (or resume) a session for a device and category |
| POST | `/api/stop` | Stop a session, compute counted seconds, return rank |
| GET | `/api/board?period=day\|week&deviceId=` | Leaderboard with your row marked |
| GET | `/api/me?deviceId=` | Your totals, streak, ranks, running session |
| GET | `/api/history?deviceId=` | This week (Mon–Sun) and last week daily totals and your 50 recent sessions |
| GET | `/api/health` | Liveness and database check |

## Environment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Supabase pooler, SSL on) |
| `IP_SALT` | Salt for the hashed IP used by the per-network device cap |
| `DEVICE_CAP_PER_NETWORK_DAY` | Optional. New browser identities allowed per network per day. Default 40. Lower it, or raise it further, per deploy. |

## Run it locally

You need Node 20 or newer, a Postgres database (any Postgres works, Supabase free tier is
what this runs on), and the Vercel CLI.

```bash
git clone https://github.com/imutkarshh07/focus-league.git
cd focus-league
npm install
```

Create a `.env` file in the project root. It is gitignored, never commit it:

```bash
DATABASE_URL=postgres://user:password@host:5432/postgres   # SSL on for hosted Postgres
IP_SALT=any-long-random-string                             # salts the hashed IP for the device cap
# DEVICE_CAP_PER_NETWORK_DAY=40                            # optional, default 40
```

Create the tables once, then run the app:

```bash
psql "$DATABASE_URL" -f db/schema.sql
npx vercel dev        # serves the four pages and the /api functions on localhost
```

The pages are plain static files with no build step. If you only need the frontend, any
static server works, but the API calls need `vercel dev` (or another server that maps
`/api/*` to the functions in `api/`).

## Deploy

```bash
npx vercel --prod
```

Set `DATABASE_URL` and `IP_SALT` in the project environment first.

## Contributing

Issues and pull requests are open to anyone. This is a small project, so keep changes
focused and explain them.

- **Bugs, ideas, questions:** open an issue at
  <https://github.com/imutkarshh07/focus-league/issues>. Say what you did, what you
  expected and what happened. Screenshots help, especially on a phone.
- **Fixes and features:** fork the repo, branch off `main`, and open a pull request against
  `main`. Describe what changed and why. For anything visual, include a screenshot at 390px
  and at 1280px, since the app is designed mobile first.
- **Good first contributions:** copy fixes, accessibility and contrast fixes, mobile layout
  polish, keyboard focus states, performance, and small tests.

Two things are out of scope, because they are the point of the project:

1. No accounts, profiles, names, avatars, comments, tracking, analytics or ads. The board is
   anonymous by design: a random tag per browser and hours, nothing else.
2. No loosening of the anti-abuse rules: sessions are timed on the server, one session is
   capped at 4 hours, a device counts at most 12 hours and 24 sessions a day, and new
   devices per network are capped.

By contributing you agree your changes are licensed under the same terms as the rest of the
repository.
