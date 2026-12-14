<div align="center">

<img src="public/icon-192.png" alt="Remember logo" width="88" height="88">

# Remember

**Your tasks, plans, calendar, habits, money and belongings in one calm, fast app.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Vercel](https://img.shields.io/badge/Hosted%20on-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)
[![Neon](https://img.shields.io/badge/Database-Neon%20Postgres-00E599?logo=postgresql&logoColor=white)](https://neon.tech/)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)](#installable-and-fast)
[![Tests](https://img.shields.io/badge/tests-81%20passing-2EA44F?logo=vitest&logoColor=white)](#testing)

[Features](#features) &nbsp;·&nbsp; [Screenshots](#screenshots) &nbsp;·&nbsp; [Getting started](#getting-started) &nbsp;·&nbsp; [Architecture](#architecture) &nbsp;·&nbsp; [Deploying](#deploying) &nbsp;·&nbsp; [Version history](#version-history)

<br>

<img src="docs/screenshots/desktop/home.png" alt="Remember home screen on desktop" width="100%">

</div>

---

## Overview

Remember is an installable web app (PWA) that keeps track of what you need to do, what you spend, and when the things you own need attention. It opens instantly, works offline, syncs to your account when you are back online, and sends push reminders before things are due.

> [!NOTE]
> All screenshots in this README use the app's built-in sample data. No real personal data is shown.

<table>
<tr>
<td width="33%" valign="top">

**Plan your days**<br>
Tasks, repeating chores, imported study plans and a full calendar with drag and drop.

</td>
<td width="33%" valign="top">

**Build good habits**<br>
Daily habits with streaks, a focus timer and a weekly review.

</td>
<td width="33%" valign="top">

**Stay on top of money and things**<br>
Income, budgets, bills, goals, vehicles, appliances, warranties and subscriptions.

</td>
</tr>
</table>

---

## Contents

- [Overview](#overview)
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
- [License](#license)

---

## Features

| Area | What you can do |
| :--- | :--- |
| **Home** | Day summary, money snapshot, budget ring, today's list, quick add, schedule health |
| **Tasks** | One-time and repeating tasks, deadlines, categories, tags, attachments, auto-plan |
| **Plans** | Import a study or work schedule from CSV or Excel, edit in bulk, repeat, loop, shift, pause |
| **Calendar** | Day, 3 Day, Week, Month, Year and List views with drag to move, resize and create |
| **Track** | Habits with streaks and heatmap, focus timer, weekly review |
| **Money** | Income, expenses, budgets, report, bills, savings goals, subscriptions |
| **Assets** | Maintenance by date and by km or hours, warranties, insurance, documents |
| **Sync** | Email accounts, offline-first storage, cloud sync, Google Calendar two-way sync |
| **Alerts** | Web push reminders and a morning daily brief |
| **Search** | Search everything with <kbd>Ctrl</kbd> + <kbd>K</kbd>, <kbd>Cmd</kbd> + <kbd>K</kbd> or <kbd>/</kbd> |

<details>
<summary><b>Layout</b></summary>

- **Desktop:** a left sidebar with search, the main tabs and pinned items; the page in the middle; a right "Today / Focus" panel; and a bottom "now and next" bar with focus timer controls.
- **Phone:** a bottom tab bar, a floating add button and the same "now and next" bar.
- Minimal dark theme: near-black layered surfaces, Inter font, grey for secondary text, one accent colour, and colour used only for content such as categories. Line icons only, 8 px spacing grid, 44 px tap targets.

</details>

<details>
<summary><b>Home</b></summary>

- Greeting with a one-line summary: what is overdue and what is due this week.
- Money snapshot for the month: income, spent, left, renewals, subscriptions and budget used, with a daily allowance.
- Budget alerts, for example when a category is close to its limit.
- Today's list and the week ahead, with quick links to auto-plan, calendar and focus.
- Quick add for expense, income, task, meter reading and plan.

</details>

<details>
<summary><b>Tasks</b></summary>

- One-time and repeating tasks: every N days, weeks or months, on chosen weekdays, counted from the due date or from when you finished.
- Due dates, times, deadlines, categories and tags.
- Overdue, today and upcoming groups, with Done, Skip and Archive.
- Attachments on tasks, stored per user on the server.
- **Auto-plan** places unscheduled tasks into free time in your day.

</details>

<details>
<summary><b>Plans (schedule import)</b></summary>

- Import a study or work schedule from **CSV or Excel (.xlsx)**, or from a table made by an AI assistant (a ready-made prompt is built in).
- Editable bulk preview grid before anything is saved: fix titles, days, times and durations, skip rows, apply bulk edits.
- Repeat individual rows, or loop the whole plan when it ends.
- Pause, shift by days, export to CSV, or delete a plan.
- Deadlines per item: same day, next day, or an exact date.
- Clash warnings when two items overlap, with keep, move or cancel.
- Progress per plan. See the [import format](#plan-import-format-csv--excel).

</details>

<details>
<summary><b>Calendar</b></summary>

- Day, 3 Day, Week, Month, Year and List views.
- Time blocks for timed tasks. Drag to move, drag the edge to resize, drag on empty space to create.
- Drag tasks from the side panel onto the calendar to schedule them.
- Quick-add parser, for example `Gym tomorrow 7pm 1h`.
- Search, calendar filters (tasks, subscriptions, income, servicing) and a mini month.
- Fits the screen without page scrolling on both phone and desktop.

</details>

<details>
<summary><b>Track</b></summary>

- **Habits** with daily check-ins, counts (for example glasses of water), streaks and an 18-week heatmap.
- **Focus timer** in Pomodoro style that keeps running across tabs and logs focus time.
- **Weekly review**: what got done, what slipped, habits and focus at a glance.

</details>

<details>
<summary><b>Money</b></summary>

- Salary and other income, manual expenses and categories.
- Overview by week, month, quarter, year or a custom range, with cash flow and "where the money went".
- Monthly report with spending by day, by category compared with last month, and the biggest expenses.
- Budgets per category with progress.
- **Bills** with due dates and an autopay flag, and reminders before they are due.
- **Savings goals** with progress.
- Subscriptions with renewal dates and monthly cost.

</details>

<details>
<summary><b>Assets</b></summary>

- Vehicles, appliances, gadgets and documents.
- Maintenance by date and by usage (km, miles, hours, litres or cycles), for example "service every 5,000 km or 6 months".
- Log meter readings; items show Overdue or Due soon.
- Warranty, insurance and document expiry reminders.

</details>

<details>
<summary><b>Accounts, sync and Google Calendar</b></summary>

- Email and password accounts. Each account has its own private data.
- Offline-first: the app works from local storage and syncs to the server when online.
- Data from the older browser-only version is moved into the account on first sign-in. A backup copy stays in the browser.
- Connect a Google account in Settings to sync timed tasks with Google Calendar in both directions.

> [!IMPORTANT]
> Google Calendar sync needs a Google OAuth client set up by the app owner. See [Environment variables](#environment-variables).

</details>

<details>
<summary><b>Notifications and daily brief</b></summary>

- Web push notifications for tasks, deadlines, bills, maintenance and habits.
- A morning daily brief with what is on today.
- Notifications can be snoozed for an hour or until tomorrow.
- A server job runs every 15 minutes. Every notification has a key, so it is never sent twice.

</details>

<details id="installable-and-fast">
<summary><b>Installable and fast</b></summary>

- Installable PWA with a service worker; repeat visits load from cache.
- Preact instead of React at runtime: about 40 KB gzipped first-load JavaScript instead of 127 KB.
- Lazy-loaded pages and an inline prefetch of account data in `index.html`.

| Measurement (phone, Slow 4G, 4x CPU slowdown) | Before | After |
| :--- | ---: | ---: |
| First paint | 1.3 s | 0.6 s |
| Ready to use | 1.8 s | 1.35 s |
| Repeat visit | 1.7 s | 0.7 s |

</details>

---

## Screenshots

### Desktop

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/calendar.png" alt="Calendar week view"><p align="center"><sub>Calendar, week view with task panel</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/calendar-month.png" alt="Calendar month view"><p align="center"><sub>Calendar, month view</sub></p></td>
</tr>
<tr>
<td><img src="docs/screenshots/desktop/tasks.png" alt="Tasks"><p align="center"><sub>Tasks with repeats, deadlines and status</sub></p></td>
<td><img src="docs/screenshots/desktop/track.png" alt="Habits"><p align="center"><sub>Habits with streaks and heatmap</sub></p></td>
</tr>
<tr>
<td><img src="docs/screenshots/desktop/money.png" alt="Money overview"><p align="center"><sub>Money overview with cash flow and budgets</sub></p></td>
<td><img src="docs/screenshots/desktop/money-report.png" alt="Money report"><p align="center"><sub>Monthly money report</sub></p></td>
</tr>
</table>

<details>
<summary><b>More desktop screenshots</b></summary>
<br>

| Assets |
| :---: |
| <img src="docs/screenshots/desktop/assets.png" alt="Assets with maintenance status" width="100%"> |

</details>

### Mobile

| Home | Calendar | Tasks | Habits |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/mobile/home.png" alt="Home on phone" width="190"> | <img src="docs/screenshots/mobile/calendar.png" alt="Calendar on phone" width="190"> | <img src="docs/screenshots/mobile/tasks.png" alt="Tasks on phone" width="190"> | <img src="docs/screenshots/mobile/track.png" alt="Habits on phone" width="190"> |

<details>
<summary><b>More mobile screenshots</b></summary>
<br>

| Calendar month | Money | Money report | Assets |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/mobile/calendar-month.png" alt="Calendar month on phone" width="190"> | <img src="docs/screenshots/mobile/money.png" alt="Money on phone" width="190"> | <img src="docs/screenshots/mobile/money-report.png" alt="Money report on phone" width="190"> | <img src="docs/screenshots/mobile/assets.png" alt="Assets on phone" width="190"> |

</details>

---

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Frontend | TypeScript, Preact (through React-compatible aliases), Vite 7 |
| Styling | Plain CSS (`src/minimal.css` on top of `src/styles.css` and `src/future.css`), Inter via `@fontsource-variable/inter` |
| Spreadsheet import | `read-excel-file` for Excel, built-in CSV parser |
| Backend | Vercel Functions in `api/`, using web-standard `Request` and `Response` |
| Database | Neon serverless Postgres (`@neondatabase/serverless`); PGlite for local development and tests |
| Notifications | Web Push (`web-push`, VAPID) |
| Scheduling | Vercel Schedules, every 15 minutes, calling `/api/cron` |
| Testing | Vitest |
| Hosting | Vercel |

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (installable PWA)"]
    UI["Preact UI<br/>src/pages"]
    LS[("localStorage")]
    SY["Sync queue<br/>src/lib/sync.ts"]
    SW["Service worker<br/>sw/sw.js"]
    UI <--> LS
    UI --> SY
  end

  subgraph Vercel["Vercel Functions (api/)"]
    AUTH["auth / me"]
    STATE["state"]
    PUSH["push"]
    GOOG["google"]
    ATT["attachments"]
    CRON["cron<br/>every 15 min"]
  end

  DB[("Neon Postgres")]
  GCAL["Google Calendar"]

  SY <-->|"GET / PUT /api/state"| STATE
  UI --> AUTH
  UI --> PUSH
  UI --> GOOG
  UI --> ATT
  AUTH --> DB
  STATE --> DB
  PUSH --> DB
  ATT --> DB
  GOOG <--> GCAL
  GOOG --> DB
  CRON --> DB
  CRON -->|"web push"| SW
  CRON <--> GCAL
```

- **Local-first.** Every screen reads from local state, so the app opens instantly and works offline. Changes are saved to `localStorage` and sent to `PUT /api/state` in the background. `src/lib/sync.ts` handles merging and retries.
- **One document per user.** Each user's app data is one JSON document in `user_state`, with a revision number so two devices never silently overwrite each other. Small separate tables hold push subscriptions, sent-notification keys, Google links and attachments.
- **Auth.** Passwords are hashed with scrypt. Sessions use a signed, HTTP-only, secure cookie. Login is rate limited. If `AUTH_SECRET` is not set, a random signing key is created once and kept in `app_config`.
- **Tables are created automatically** on the first request, so a new Neon database needs no manual setup.
- **Shared logic.** The core rules live in pure TypeScript in `src/lib/` (reminder engine, schedule, calendar, finance, habits, focus, review, search, auto-schedule). The UI, the server and the tests all use the same code.

<details>
<summary><b>How a reminder is sent</b></summary>

```mermaid
sequenceDiagram
  participant S as Vercel Schedules
  participant C as /api/cron
  participant D as Neon Postgres
  participant P as Push service
  S->>C: every 15 minutes
  C->>D: load users with push subscriptions
  C->>C: work out due notifications (api/_lib/notify.ts)
  loop each due notification
    C->>D: insert key into push_log (skip if already there)
    C->>P: send web push
  end
  C->>D: sync Google Calendar for connected accounts
```

Because the key is saved before the message is sent, two runs that overlap never send the same alert twice.

</details>

---

## Folder structure

```text
remember-app/
├── api/                      Vercel Functions (server)
│   ├── _lib/                 shared server code: auth, db, http, push, notify, gcal
│   ├── auth/                 signup, login, logout
│   ├── google/[action].ts    Google Calendar status, connect, callback, sync, disconnect
│   ├── push/[action].ts      VAPID key, subscribe, unsubscribe, test
│   ├── attachments.ts        task attachments
│   ├── cron.ts               scheduled job: reminders and Google sync
│   ├── me.ts                 current user
│   └── state.ts              load and save the user's data
├── dev/apiPlugin.ts          runs the api/ routes inside the Vite dev server
├── docs/screenshots/         desktop/ and mobile/ images for this README
├── public/                   icons and web app manifest
├── server-tests/             API tests (run against PGlite)
├── src/
│   ├── lib/                  pure logic and unit tests (*.test.ts)
│   ├── pages/                Home, Calendar, Tasks, Plans, Track, Money, Assets, More, Login
│   ├── App.tsx, Root.tsx     app, navigation, sign-in gate
│   ├── Shell.tsx             sidebar, Today / Focus panel, now-and-next bar
│   ├── ui.tsx                shared UI pieces and the LineIcon set
│   ├── minimal.css           current theme (loaded last)
│   └── main.tsx              entry point
├── sw/sw.js                  service worker source
├── index.html                includes the inline boot prefetch
├── vercel.json               build settings, 15-minute schedule, cache headers
└── vite.config.ts            Preact aliases and service worker build
```

---

## Getting started

> [!TIP]
> You do not need a database to run the app locally. Without `DATABASE_URL`, the dev server runs the API on an in-process Postgres (PGlite) saved in `.local-db/`.

**Requirements:** Node.js 20 or newer and npm.

```bash
git clone https://github.com/Veda-rathna/remember-app.git
cd remember-app
npm install
npm run dev
```

Open the address Vite prints (usually `http://localhost:5173`), create an account, and tap **Show me with sample data** on the Home screen to explore.

To use a real Neon database locally, create a `.env.local` file (ignored by git) and set `DATABASE_URL`. Delete `.local-db/` at any time to start fresh.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start the app and API locally |
| `npm run build` | Type-check the app and API, then build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run all tests once |

---

## Environment variables

Set these in **Vercel > Project > Settings > Environment Variables**.

> [!CAUTION]
> Never commit real values. All `.env*` files are ignored by git.

| Name | Required | Purpose |
| :--- | :---: | :--- |
| `DATABASE_URL` | Yes, in production | Neon Postgres connection string. Added automatically when you connect a Neon database in Vercel > Storage. `POSTGRES_URL` also works. |
| `AUTH_SECRET` | No | Key for signing session cookies. If missing, one is generated and kept in the database. |
| `GOOGLE_CLIENT_ID` | For Google Calendar | OAuth client ID from Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | For Google Calendar | OAuth client secret. Redirect URI: `https://<your-domain>/api/google/callback`. |
| `APP_URL` | No | Public address of the app, used for OAuth redirects. Defaults to the request's own address. |
| `CRON_SECRET` | No | If set, `/api/cron` requires `Authorization: Bearer <CRON_SECRET>`. Otherwise only the Vercel scheduler can call it. |
| `VAPID_PUBLIC_KEY`<br>`VAPID_PRIVATE_KEY` | No | Web Push keys. If missing, a key pair is generated once and kept in the database. |
| `PUSH_SUBJECT` | No | Contact URL or `mailto:` sent with push messages. |

---

## Deploying

The app is hosted on Vercel with the Vite preset (build command `npm run build`, output `dist`).

1. Create a Vercel project from this repository, or run `npx vercel` in the project folder.
2. In **Storage**, connect a Neon Postgres database. This adds `DATABASE_URL`.
3. Add any optional variables from the table above.
4. Deploy:

   ```bash
   npx vercel deploy --prod
   ```

   When the repository is connected to Vercel, every push to `main` deploys automatically.

> [!WARNING]
> The 15-minute reminder job is defined in `vercel.json` under `schedules`. If your Vercel plan does not support it, switch it to a daily cron, which means reminders arrive less often.

---

## Testing

```bash
npm test
```

There are **81 tests** in two groups:

| Suite | Covers |
| :--- | :--- |
| `src/lib/*.test.ts` | Reminder engine, plans and import, calendar, sync, habits, focus, bills, review, search, auto-plan |
| `server-tests/*.test.ts` | Signup, login, rate limiting, per-user data, push, attachments, cron |

Server tests run against PGlite, so they need no database or network.

---

## Plan import format (CSV / Excel)

The first row is the header. Column names are matched loosely; for example `task`, `topic` or `subject` all mean `title`. Unknown columns are added to the notes. Comma, semicolon and tab separators are detected automatically.

```csv
title,day,time,duration_min,deadline,repeat,category,notes
Arrays: two pointers and sliding window,1,07:00,90,23:00,none,DSA,Solve 5 easy + 2 medium
Strings: hashing and anagrams,2,07:00,90,23:00,none,DSA,
Dynamic programming basics,3,07:00,120,+1 12:00,none,DSA,"Fibonacci, climbing stairs, knapsack"
Revise and revisit the week,Sat,10:00,120,,weekly,Revision,Redo the problems you got wrong
Mock interview,Sun,18:00,60,,weekly,Interview,
```

| Column | Meaning |
| :--- | :--- |
| `title` | What to do. Required. |
| `day` | `1` is the plan's first day, `2` the next, and so on. A weekday name such as `Mon` or `Sat` also works. |
| `date` | Optional exact date. Overrides `day`. |
| `time` | Start time, 24-hour `HH:MM`. Empty means any time that day. |
| `duration_min` | Minutes. A column named in hours, such as `hours`, is converted. |
| `deadline` | `HH:MM` on the same day, `+1 HH:MM` for the next day, or a date. |
| `repeat` | `none`, `daily`, `weekly`, `weekdays` or `weekends`. |
| `category` | Short group name. New categories are created automatically. |
| `notes` | Links, resources or sub-topics. Wrap in double quotes if the value has a comma. |

> [!TIP]
> The import screen has a ready-made AI prompt. Paste it into any AI assistant with your goal, and it returns a CSV in exactly this format.

---

## API reference

All routes are under `/api`, return JSON, and use the session cookie.

| Method | Route | Description |
| :--- | :--- | :--- |
| `POST` | `/auth/signup` | Create an account (`email`, `password`, optional `name`) |
| `POST` | `/auth/login` | Sign in. Rate limited after repeated failures |
| `POST` | `/auth/logout` | Sign out |
| `GET` | `/me` | Current user, or `401` |
| `GET` `PUT` | `/state` | Load or save the user's data document (`409` if another device saved first) |
| `GET` | `/push/key` | Public VAPID key for subscribing |
| `POST` | `/push/{action}` | Subscribe, unsubscribe, send a test notification |
| `GET` `POST` | `/google/{action}` | Status, connect, OAuth callback, sync, disconnect |
| `GET` `POST` `DELETE` | `/attachments` | Task attachments |
| `GET` | `/cron` | Scheduled job: due reminders and Google sync |

---

## Version history

The git history follows the app's real releases; each version is one commit.

| Date | Version | Changes |
| :--- | :--- | :--- |
| 2026-12-10 | **v1** | MVP: tasks, assets with km/hours and date maintenance, subscriptions, reminders, money summary. Data stored in the browser only. |
| 2026-12-10 | **v2** | Salary and income, budgets, manual expenses, money overview, purple redesign. |
| 2026-12-14 | **v3** | Plans: CSV/Excel schedule import, editable preview, repeats and loops, deadlines, clash warnings, schedule health meter. |
| 2026-12-14 | **Holo** | Futuristic dark design with line icons and larger tap targets. |
| 2026-12-14 | **Holo v2** | All emojis replaced with line icons, spacing pass, new hex app icon. |
| 2026-12-14 | **Calendar** | Calendar tab with six views, drag to schedule, quick add and filters. |
| 2026-12-14 | **Accounts** | Email and password accounts, Neon Postgres, offline-first cloud sync. |
| 2026-12-14 | **Features** | Push reminders, daily brief, auto-plan, Google Calendar sync, habits, focus timer, weekly review, bills, goals, search, service worker, Preact speed-up. |
| 2026-12-14 | **Minimal** | Sleek, quiet dark redesign: sidebar, Today / Focus panel, now-and-next bar, Inter font, one accent colour. |

The `pixel-theme` branch keeps an experimental pixel-art design that was never released.

---

## Roadmap

- [x] Local-first MVP with tasks, assets and money
- [x] Schedule import from CSV and Excel
- [x] Calendar with drag and drop
- [x] Accounts and cloud sync
- [x] Push reminders, habits, focus timer, bills and goals
- [x] Minimal redesign
- [ ] Finish Google Calendar setup in production (OAuth client and consent screen)
- [ ] Share lists and plans with family members
- [ ] Recurring income and expense rules with automatic entries
- [ ] Full data export and restore (JSON backup)
- [ ] Photo capture for receipts and asset documents
- [ ] Notification actions (mark done, snooze) and home screen widgets

---

## License

Private project. All rights reserved. Please ask before reusing the code.

<div align="center">
<sub>Built with Preact, Vite, Vercel and Neon.</sub>
</div>
