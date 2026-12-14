# Remember

**A personal life-management app: tasks, study and work plans, calendar, habits, money, and the things you own, all in one place.**

Live app: [remember-life-app.vercel.app](https://remember-life-app.vercel.app)

Remember is an installable web app (PWA) that keeps track of what you need to do, what you spend, and when your things need attention. It works offline, syncs to your account when you are back online, and sends push reminders before things are due.

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home screen" width="260">
  <img src="docs/screenshots/calendar-month.png" alt="Calendar month view" width="260">
  <img src="docs/screenshots/track-habits.png" alt="Habits in the Track tab" width="260">
</p>

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Folder structure](#folder-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Deploying](#deploying)
- [Testing](#testing)
- [Plan import format (CSV / Excel)](#plan-import-format-csv--excel)
- [API reference](#api-reference)
- [Version history](#version-history)
- [Roadmap](#roadmap)

---

## Features

### Home
- Greeting with a one-line summary: what is overdue and what is due this week.
- Money snapshot for the month: income, spent, left, budget used and daily allowance left.
- "What's left today" list with quick links to due, overdue, habits, calendar and focus.
- Schedule health meter for your active plans.
- Quick add for expense, income, task, reading and plan.

### Tasks
- One-time and repeating tasks: every N days, weeks or months, on chosen weekdays, counted from the due date or from when you finished.
- Due dates, times, deadlines, categories and tags.
- Overdue, today and upcoming groups.
- Attachments on tasks (stored on the server per user).
- Auto-plan: places unscheduled tasks into free time slots in your day.

### Plans (schedule import)
- Import a study or work schedule from **CSV or Excel (.xlsx)**, or paste one made by an AI assistant (a ready-made prompt is built in).
- Editable bulk preview grid before anything is saved: fix titles, days, times and durations, skip rows, apply bulk edits.
- Repeat individual rows, or loop the whole plan when it ends.
- Pause, shift by days, export to CSV, or delete a plan.
- Deadlines per item (same day, next day, or an exact date).
- Clash warnings when two items overlap, with keep, move or cancel.
- Progress per plan.

### Calendar
- Day, 3 Day, Week, Month, Year and List views.
- Time blocks for timed tasks; drag to move, drag the edge to resize, drag on empty space to create.
- Drag tasks from the side panel onto the calendar to schedule them.
- Quick-add parser ("Gym tomorrow 6pm for 1h").
- Search, category filters and a mini month for fast jumps.
- Built to fit the screen with no page scroll, on phone and desktop.
- Two-way Google Calendar sync (optional, see below).

### Track
- **Habits** with daily check-ins, counts (for example glasses of water), streaks and a heatmap.
- **Focus timer** (Pomodoro style) that keeps running across tabs and logs focus time.
- **Weekly review**: what got done, what slipped, habits and focus at a glance.

### Money
- Salary and other income, manual expenses, categories.
- Monthly budgets per category with progress.
- Overview and a "money gained" report by month.
- **Bills** with due dates and autopay flag; reminders before they are due.
- **Savings goals** with progress.

### Assets
- Vehicles, appliances, gadgets and documents.
- Maintenance by date and by usage (km or hours), for example "service every 5,000 km or 6 months".
- Warranties, insurance and document expiry reminders.
- Subscriptions with renewal dates and monthly cost.

### Accounts and sync
- Email and password accounts; each account has its own private data.
- Offline-first: the app works from local storage and syncs to the server when online.
- Data from the older browser-only version is moved into the account on first sign-in (a backup copy is kept in the browser).

### Notifications and daily brief
- Web push notifications for tasks, deadlines, bills, maintenance and habits.
- A morning daily brief with what is on today.
- A server job runs every 15 minutes; every notification has a key so it is never sent twice.

### Google Calendar
- Connect a Google account from Settings to sync timed tasks with Google Calendar in both directions.
- Needs a Google OAuth client set up by the app owner (see [Environment variables](#environment-variables)).

### Search
- Search everything (tasks, plans, money, assets) with `Ctrl+K` / `Cmd+K` or `/`.

### Installable and fast
- Installable PWA with a service worker; repeat visits load from cache.
- Preact instead of React at runtime (about 40 KB gzipped first-load JavaScript), lazy-loaded pages, and an inline prefetch of account data in `index.html`.
- Clean dark "holo" design: thin lines, cyan accent, Barlow fonts, line icons (no emojis), 44 px tap targets.

---

## Screenshots

| Calendar (week, desktop) | Plan import preview |
| --- | --- |
| <img src="docs/screenshots/calendar-week.png" alt="Calendar week view" width="480"> | <img src="docs/screenshots/plan-import.png" alt="Plan import preview" width="300"> |

| Money report | Auto-plan | Assets |
| --- | --- | --- |
| <img src="docs/screenshots/money-report.png" alt="Money report" width="240"> | <img src="docs/screenshots/auto-plan.png" alt="Auto-plan" width="240"> | <img src="docs/screenshots/assets.png" alt="Assets" width="240"> |

Screenshots use sample data.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | TypeScript, Preact (through React-compatible aliases), Vite 7 |
| Styling | Plain CSS (`src/future.css`, `src/styles.css`), `@fontsource/barlow`, `@fontsource/barlow-condensed` |
| Spreadsheet import | `read-excel-file` (Excel), built-in CSV parser |
| Backend | Vercel Functions (`api/`), web-standard `Request` / `Response` handlers |
| Database | Neon serverless Postgres (`@neondatabase/serverless`); PGlite for local development and tests |
| Notifications | Web Push (`web-push`, VAPID) |
| Scheduling | Vercel Schedules, every 15 minutes, calling `/api/cron` |
| Testing | Vitest |
| Hosting | Vercel |

---

## Architecture

```
 Browser (PWA)                                   Vercel
 ┌─────────────────────────────┐                 ┌──────────────────────────────┐
 │ Preact UI (src/pages)       │   /api/state    │ Functions (api/)             │
 │ Local state + localStorage  │ ──────────────▶ │  auth, me, state, push,      │
 │ Sync queue (src/lib/sync)   │ ◀────────────── │  google, attachments, cron   │
 │ Service worker (sw/sw.js)   │                 └──────────────┬───────────────┘
 └──────────────┬──────────────┘                                │
                │ push messages                                 ▼
                └──────────────◀────── Web Push ◀──── Neon Postgres
                                                     (users, user_state, push_subs,
                                                      push_log, google_accounts,
                                                      gcal_links, attachments,
                                                      app_config)
```

- **Local-first.** All screens read from local state, so the app opens instantly and works offline. Changes are saved to `localStorage` and pushed to `PUT /api/state` in the background. `src/lib/sync.ts` handles merging and retry.
- **One document per user.** Each user's app data is stored as one JSON document in `user_state`. Small, separate tables hold push subscriptions, sent-notification keys, Google links and attachments.
- **Auth.** Passwords are hashed with scrypt. Sessions use a signed HTTP-only cookie. If `AUTH_SECRET` is not set, a random signing key is created once and stored in `app_config`. Login has rate limiting.
- **Reminders.** `/api/cron` runs every 15 minutes. It works out which notifications are due (`api/_lib/notify.ts`), claims each one's key in `push_log` first, and only then sends it. Overlapping runs therefore never send the same alert twice.
- **Tables are created automatically** on the first request, so a fresh Neon database needs no manual setup.
- **Core logic is pure TypeScript** in `src/lib/` (reminder engine, schedule, calendar, finance, habits, focus, review, search, auto-schedule), shared by the UI, the server and the tests.

---

## Folder structure

```
remember-app/
├── api/                      Vercel Functions (server)
│   ├── _lib/                 shared server code: auth, db, http, push, notify, gcal
│   ├── auth/                 signup, login, logout
│   ├── google/[action].ts    Google Calendar connect, callback, sync, disconnect
│   ├── push/[action].ts      push subscribe / unsubscribe / test
│   ├── attachments.ts        task attachments
│   ├── cron.ts               scheduled job: reminders + Google sync
│   ├── me.ts                 current user
│   └── state.ts              load / save the user's data
├── dev/apiPlugin.ts          runs the api/ routes inside the Vite dev server
├── docs/screenshots/         images used in this README
├── public/                   icons and web app manifest
├── server-tests/             API tests (run against PGlite)
├── src/
│   ├── lib/                  pure logic + unit tests (*.test.ts)
│   ├── pages/                Home, Calendar, Tasks, Plans, Track, Money, Assets, More, Login ...
│   ├── future/topo.svg       background artwork
│   ├── App.tsx, Root.tsx     app shell, navigation, sign-in gate
│   ├── ui.tsx                shared UI pieces and the LineIcon set
│   ├── future.css            main theme
│   └── main.tsx              entry point
├── sw/sw.js                  service worker source
├── index.html                includes the inline boot prefetch
├── vercel.json               build settings, 15-minute schedule, cache headers
└── vite.config.ts            Preact aliases, service worker build
```

---

## Getting started

Requirements: **Node.js 20 or newer** and npm.

```bash
git clone https://github.com/Veda-rathna/remember-app.git
cd remember-app
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173).

You do not need a database for local development. When `DATABASE_URL` is not set, the dev server runs the API with an in-process Postgres (PGlite) saved in `.local-db/`. Delete that folder to start fresh.

To develop against a real Neon database, create a `.env.local` file (it is ignored by git) and set `DATABASE_URL`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app and API locally |
| `npm run build` | Type-check app and API, then build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run all tests once |

---

## Environment variables

Set these in **Vercel > Project > Settings > Environment Variables**. Never commit real values; `.env*` files are ignored by git.

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes (production) | Neon Postgres connection string. Added automatically when you connect a Neon database in Vercel > Storage. `POSTGRES_URL` is also accepted. |
| `AUTH_SECRET` | No | Key for signing session cookies. If missing, one is generated and kept in the database. |
| `GOOGLE_CLIENT_ID` | For Google Calendar | OAuth client ID from Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | For Google Calendar | OAuth client secret. Redirect URI: `https://<your-domain>/api/google/callback`. |
| `APP_URL` | No | Public address of the app, used for OAuth redirects. Defaults to the request's own address. |
| `CRON_SECRET` | No | If set, `/api/cron` requires `Authorization: Bearer <CRON_SECRET>`. Otherwise only the Vercel scheduler may call it. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | Web Push keys. If missing, a key pair is generated once and stored in the database. |
| `PUSH_SUBJECT` | No | Contact URL or `mailto:` sent with push messages. |

---

## Deploying

The app is hosted on Vercel (framework preset: Vite, build command `npm run build`, output `dist`).

1. Create a Vercel project from this repository, or run `npx vercel` in the folder.
2. In **Storage**, connect a Neon Postgres database. This adds `DATABASE_URL`.
3. Add any optional variables from the table above.
4. Deploy:
   ```bash
   npx vercel deploy --prod
   ```
   If the repository is connected to Vercel, every push to `main` deploys automatically.

The 15-minute reminder job is set in `vercel.json` under `schedules`. If your Vercel plan does not support it, change it to a daily cron.

---

## Testing

```bash
npm test
```

There are 81 tests in total:

- `src/lib/*.test.ts`: reminder engine, plans and import, calendar, sync, and the newer features (habits, focus, bills, review, search, auto-plan).
- `server-tests/*.test.ts`: signup, login, rate limiting, per-user data, push, attachments and cron. These run against PGlite, so no database or network is needed.

---

## Plan import format (CSV / Excel)

The first row is the header. Column names are matched loosely (for example `task`, `topic` or `subject` all mean `title`). Unknown columns are added to the notes.

```csv
title,day,time,duration_min,deadline,repeat,category,notes
Arrays: two pointers and sliding window,1,07:00,90,23:00,none,DSA,Solve 5 easy + 2 medium
Strings: hashing and anagrams,2,07:00,90,23:00,none,DSA,
Dynamic programming basics,3,07:00,120,+1 12:00,none,DSA,"Fibonacci, climbing stairs, knapsack"
Revise and revisit the week,Sat,10:00,120,,weekly,Revision,Redo the problems you got wrong
Mock interview,Sun,18:00,60,,weekly,Interview,
```

| Column | Meaning |
| --- | --- |
| `title` | What to do (required). |
| `day` | `1` is the plan's first day, `2` the next, and so on. A weekday name (`Mon`, `Sat`) also works. |
| `date` | Optional exact date; overrides `day`. |
| `time` | Start time, 24-hour `HH:MM`. Empty means any time that day. |
| `duration_min` | Minutes. A column named in hours (for example `hours`) is converted. |
| `deadline` | `HH:MM` on the same day, `+1 HH:MM` for the next day, or a date. |
| `repeat` | `none`, `daily`, `weekly`, `weekdays` or `weekends`. |
| `category` | Short group name. New categories are created automatically. |
| `notes` | Links, resources or sub-topics. Wrap in double quotes if the value has a comma. |

Comma, semicolon and tab separated files are detected automatically. The template and an AI prompt can be copied from the import screen.

---

## API reference

All routes are under `/api`. They return JSON and use the session cookie.

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/auth/signup` | Create an account (`email`, `password`, optional `name`). |
| `POST` | `/auth/login` | Sign in. Rate limited after repeated failures. |
| `POST` | `/auth/logout` | Sign out. |
| `GET` | `/me` | Current user, or 401. |
| `GET` / `PUT` | `/state` | Load or save the user's data document. |
| `GET` | `/push/key` | Public VAPID key for subscribing. |
| `POST` | `/push/{action}` | Subscribe, unsubscribe and send a test notification. |
| `GET` / `POST` | `/google/{action}` | Connect, OAuth callback, sync and disconnect Google Calendar. |
| `GET` / `POST` / `DELETE` | `/attachments` | Task attachments. |
| `GET` | `/cron` | Scheduled job: due reminders and Google sync. |

---

## Version history

The git history follows the app's real releases. Each commit is one version.

| Date | Version | Changes |
| --- | --- | --- |
| 2026-12-10 | v1 | MVP: tasks, assets with km/hours and date maintenance, subscriptions, reminders, money summary. Data in the browser only. |
| 2026-12-10 | v2 | Salary and income, budgets, manual expenses, money overview, purple redesign. |
| 2026-12-14 | v3 | Plans: CSV/Excel schedule import, editable preview, repeats and loops, deadlines, clash warnings, schedule health meter. |
| 2026-12-14 | Holo | New clean, futuristic dark design with line icons and larger tap targets. |
| 2026-12-14 | Holo v2 | All emojis replaced with line icons, spacing pass, new hex app icon. |
| 2026-12-14 | Calendar | Calendar tab with six views, drag to schedule, quick add, filters. |
| 2026-12-14 | Accounts | Email/password accounts, Neon Postgres, offline-first cloud sync. |
| 2026-12-14 | Features | Push reminders, daily brief, auto-plan, Google Calendar sync, habits, focus timer, weekly review, bills, goals, search, PWA service worker, Preact speed-up. |

The `pixel-theme` branch keeps an experimental pixel-art design that was never released.

---

## Roadmap

- Finish Google Calendar setup in production (OAuth client and consent screen).
- Share lists and plans with family members.
- Recurring income and expense rules with automatic entries.
- Export and import of all data (JSON backup and restore).
- Receipt and document photo capture for expenses and assets.
- Native-feeling home screen widgets and notification actions (mark done, snooze).
- Optional end-to-end encryption of the user data document.

---

## License

Private project. All rights reserved. Please ask before reusing the code.
