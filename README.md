<div align="center">

<img src="public/icon-192.png" alt="Lifora logo" width="88" height="88">

# Lifora

**Your tasks, plans, calendar, habits, goals, money and belongings in one calm, fast app.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Preact](https://img.shields.io/badge/Preact-10-673AB8?logo=preact&logoColor=white)](https://preactjs.com/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Vercel](https://img.shields.io/badge/Hosted%20on-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)
[![Neon](https://img.shields.io/badge/Database-Neon%20Postgres-00E599?logo=postgresql&logoColor=white)](https://neon.tech/)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)](#installable-and-fast)
[![Tests](https://img.shields.io/badge/tests-482%20passing-2EA44F?logo=vitest&logoColor=white)](#testing)

[Features](#features) &nbsp;·&nbsp; [Screenshots](#screenshots) &nbsp;·&nbsp; [Getting started](#getting-started) &nbsp;·&nbsp; [Architecture](#architecture) &nbsp;·&nbsp; [Deploying](#deploying) &nbsp;·&nbsp; [Version history](#version-history)

<br>

<img src="docs/screenshots/desktop/home.png" alt="Lifora home screen on desktop" width="100%">

</div>

---

## Overview

Lifora is an installable web app (PWA) that keeps track of what you need to do, what you spend, who owes you, and when the things you own need attention. Type or say things in plain words ("Petrol 500", "Gym 6am daily") and Lifora files them in the right place. It opens instantly, works offline, syncs to your account when you are back online, and sends push reminders before things are due.

<table>
<tr>
<td width="33%" valign="top">

**Plan your days**<br>
Tasks, repeating chores, imported study plans, a full calendar with drag and drop, and a morning summary.

</td>
<td width="33%" valign="top">

**Build good habits**<br>
Daily habits with streaks, goals that tie money, tasks and habits together, a focus timer and a weekly review.

</td>
<td width="33%" valign="top">

**Stay on top of money and things**<br>
Income, budgets, bills, net worth, money owed, trip groups, savings, trades, renewals and everything you own.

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

| Area | What is that you can do |
| :--- | :--- |
| **Plain words and voice** | Type or say "Pay rent 15k on 5th every month" and get a bill, "Gym 6am daily" a habit, "Petrol 500" an expense |
| **Home** | Day summary, money snapshot, goals, budgets to watch, today's list, quick box |
| **Today** | Morning summary: today's plan, overdue items, bills this week, habits, money left, renewals |
| **Tasks** | One-time and repeating tasks, steps, Inbox, waiting for, deadlines with a buffer, critical tasks, templates, auto-plan |
| **Plans** | Import a study or work schedule from CSV or Excel, edit in bulk, repeat, loop, shift, pause |
| **Calendar** | Day, 3 Day, Week, Month, Year and List views with drag to move, resize and create |
| **Track** | Habits with streaks and heatmap, goals, focus timer, weekly review, insights and life balance |
| **Life areas** | Nine areas (Career, Home, Health and more) for tasks, habits and goals, with a balance score |
| **Money** | Overview, net worth, report, bills, budgets, savings, owed, groups, trading, income, expenses, subscriptions |
| **Assets** | Maintenance by date and by km or hours, and renewals for insurance, licence, PUC, passport and more |
| **Sync** | Email accounts, offline-first storage with an unsent-changes bar, cloud sync, safe Google Calendar sync |
| **Alerts** | Web push reminders and a morning summary push |
| **Export** | Excel workbook of all your data and PDF reports (month, task list, net worth) |
| **Search** | Search everything with <kbd>Ctrl</kbd> + <kbd>K</kbd>, <kbd>Cmd</kbd> + <kbd>K</kbd> or <kbd>/</kbd> |

<details>
<summary><b>Layout</b></summary>

- **Desktop:** a left sidebar with search, the main tabs and pinned items; the page in the middle; a right "Today / Focus" panel; and a bottom "now and next" bar with focus timer controls.
- **Phone (under 600 px):** a bottom tab bar with Home, Calendar, Tasks, Money and **More**. More opens a sheet with Track, Assets and Settings, and the button shows the page's name while you are on one of them. Each page has its own floating add button with a clear label, such as "New trade" or "Add expense".
- **Tablet:** all seven tabs in the bottom bar.
- Rows of sub-tabs (for example the twelve Money tabs) fade at the edge that has more and scroll the picked tab into view. On wide screens they wrap onto two rows.
- Minimal dark theme: near-black layered surfaces, Inter font, grey for secondary text, one accent colour, and colour used only for content such as categories. Line icons only, 8 px spacing grid, 44 px tap targets.
- No browser pop-ups: confirmations, choices, colour pickers, tooltips and the time, length, date, amount and number inputs are the app's own, so they look the same on every device.
- Checked at seven screen sizes (360, 390, 430, 768, 1024, 1366 and 1920 px wide) with no sideways scrolling.

</details>

<details>
<summary><b>Plain words and voice</b></summary>

- One box on Home, in the Add menu and in Search. Type a sentence and Lifora works out what it is:

  | You type | Lifora makes |
  | :--- | :--- |
  | `Pay rent 15k on 5th every month` | A monthly bill of 15,000 due on the 5th |
  | `Gym 6am daily` | A daily habit at 6:00 AM |
  | `Petrol 500` | An expense of 500 for today |
  | `Call plumber tomorrow 10am` | A task for tomorrow at 10:00 AM |

- A preview card shows what will be saved, and you can change it before saving.
- Amounts like `2.5k` and `1.2 lakh` are understood.
- Rule-based, with no AI service, so it works offline and nothing you type leaves the device.
- **Voice:** a mic button in the quick box and in Add expense. The app explains why it needs the microphone before the browser asks.

> [!NOTE]
> Speech recognition does not work well in iPhone home screen apps. There the app offers the keyboard's own mic instead.

</details>

<details>
<summary><b>Home and morning summary</b></summary>

- Greeting with a one-line summary: what is overdue and what is due this week, and a link to **Today's summary**.
- Money snapshot for the month: income, spent, left, renewals and subscriptions, with budget used and a daily allowance. Stats shrink to fit their card on small screens.
- Goals and "Budgets to watch" shelves.
- Today's list and the week ahead, with quick links to auto-plan, calendar and focus.
- **Morning summary** screen: what is scheduled, what is due or overdue, bills in the next 7 days, habits, money left this month, budgets, renewals and goal progress. The morning push opens it. A setting hides money from the push.
- **Home screen shortcuts** (long-press the app icon): Add expense, New task, Speak or type, Today, Focus timer and Calendar. The action is kept even if you have to sign in first.
- **First-run guide** in four steps, with "Try with sample data" or "Skip". Every empty page shows a tip with an example and a button.

</details>

<details>
<summary><b>Tasks</b></summary>

- One-time and repeating tasks: every N days, weeks or months, on chosen weekdays, counted from the due date or from when you finished.
- Due dates, times, deadlines, categories and tags.
- Overdue, today and upcoming groups, with Done, Skip and Archive.
- Attachments on tasks, stored per user on the server.
- **Auto-plan** places unscheduled tasks into free time in your day.
- **Steps:** type `Pack for trip: passport, charger, cash` in quick add to make a task with steps. Tick them off as you go. With "Mark the task done when all steps are ticked" on, the last tick finishes the task.
- **Inbox:** a task added with no date (and not repeating) lands in the Inbox. Sort it by picking a date, moving it to Someday, or choosing "Done sorting" to leave it as it is.
- **Tabs:** Inbox, Active, Waiting, Someday, Done and Archived. Active leaves out anything in the Inbox, Waiting or Someday.
- **Waiting for:** note who you are waiting on. The follow-up date is 3 days ahead by default, and Lifora reminds you once it is within 7 days.
- **Buffer:** a task with a deadline aims to finish a few days before it (see [Settings](#settings)). Past the aim date but before the deadline, the task shows "Buffer used". After the deadline, it is late.
- **Pushed N times:** a task that has moved two or more times shows how often. After the third push, Lifora offers a few ways to get unstuck, at most once a day.
- **Critical tasks:** each active task gets a score from its priority, how close its deadline and due date are, how often it was pushed, how many tasks wait on it, and a goal date that is near. The top three tasks scoring 30 or more are marked critical, with the main reason. Sort the Active list by Importance to use the score. Auto-plan also places the highest-scoring tasks first.
- **Starts after:** a task can wait for other tasks. It shows "Starts after: X" until they are done, and finishing one says "Now you can start: X". Loops between tasks are not allowed.
- **Templates:** five starters (Month-end bills, Trip packing, Car service, Site visit and New month money check). Choose **Save as template** on any task to keep its steps, notes, area and tags, and use **Template** from the Add menu to start a task from one. You can delete starters you do not want.
- **Estimate vs actual:** when you mark a task with a length as done, Lifora asks how long it really took, starting from the focus time logged on it. Insights compares the two. If Auto-plan stretching is on, Auto-plan lengthens tasks by your usual ratio (up to twice the estimate), once you have five tasks to learn from.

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
<summary><b>Track and goals</b></summary>

- **Habits** with daily check-ins, counts (for example glasses of water), streaks and an 18-week heatmap.
- **Goals** such as "Japan 2027" tie a savings goal, tasks and habits together and show one progress figure, with days left and how much to save each month.
- **Focus timer** in Pomodoro style that keeps running across tabs and logs focus time.
- **Weekly review**: what got done, what slipped, habits and focus at a glance.
- **Stuck tasks** in the weekly review: up to ten tasks that were pushed three times or more, are more than 14 days overdue, have waited more than 14 days past their follow-up, or have not been touched for 30 days. **Keep** hides one for 30 days.
- **Insights** (a week, month or year): tasks done, on time, postponed, missed and skipped; focus time; time by life area, goal and plan; habit and routine rates; goals reached; estimate accuracy; most postponed tasks; a trend line; and the change from the period before.
- **Balance**: a score from 0 to 100 for each life area over the last 30 days. Half comes from tasks finished on time, a quarter from habits and a quarter from goal progress. Parts with no data are left out. An area with open items and no activity for 14 days is marked neglected.

</details>

<details>
<summary><b>Life areas</b></summary>

- Nine areas by default: Career, Education, Personal growth, Home, Health and fitness, Money admin, Hobbies, Travel and Personal projects. Manage them in Settings.
- Areas are separate from money categories. A category says what money is for; an area says which part of life a task, habit, goal, plan or focus session belongs to.
- Pick an area in the form, or type `@health` in the middle of a quick add, for example `Gym @health 6am daily`.
- On Tasks, tap an area chip to filter the list, then **Open area** for that area's page.
- Balance shows how each area is doing, and a line on Home names the most neglected area that still has open items.
- Deleting an area removes it from everything that used it.

</details>

<details>
<summary><b>Money</b></summary>

Money has twelve tabs:

| Tab | What it does |
| :--- | :--- |
| **Overview** | Week, month, quarter, year or custom range; cash flow; where the money went; next 30 days; a "Beyond spending" card |
| **Net worth** | Bank, cash, FD and loans, plus savings, trades, money owed and asset values, with a monthly history chart |
| **Report** | Spending by day, by category compared with last month, and the biggest expenses |
| **Bills** | Due dates, autopay flag and reminders before they are due |
| **Budgets** | Per-category limits with your own warning level, a "spending too fast" alert, a hint while adding an expense, carry-over, and set-up from your last 3 months |
| **Savings** | Savings goals with money in and out |
| **Owed** | Who owes you and who you owe, with pay-back-by dates, part payments and history |
| **Groups** | Shared spending, for example "Ooty trip". See below |
| **Trading** | A trading journal (not a broker link). See below |
| **Income** | Salary and other income |
| **Expenses** | Manual expenses and categories, including your share of group spending |
| **Subscriptions** | Renewal dates and monthly cost |

**Groups**
- Add friends, then type each expense as it happens in one box: `Dinner 1800`, `Petrol 2.4k`, `Hotel 1.2 lakh`. "Paid by" and "Split" stay set between entries.
- Exact amounts per person and payments between people under "More options".
- **Settle up** shows the fewest payments that clear everyone. "Move your part to Owed" puts what friends owe you on the Owed list.
- Your share counts as your own spending in reports and budgets (a switch per group).
- A "Just me" group keeps your own spending for one thing together, such as a house move.

**Trading**
- Long or short, in stocks, F&O, crypto, forex, commodities or mutual funds, with charges.
- Close all or part of a trade. Type the current price for on-paper profit.
- Booked and on-paper profit, win rate, average win and loss, best and worst trade, profit factor, profit by month and by symbol.

</details>

<details>
<summary><b>Assets and renewals</b></summary>

- Vehicles, appliances, gadgets and documents, with an optional current value for net worth.
- Maintenance by date and by usage (km, miles, hours, litres or cycles), for example "service every 5,000 km or 6 months".
- Log meter readings; items show Overdue or Due soon.
- **Renewals** tab: insurance, warranty, driving licence, RC, PUC, passport, AMC and more, grouped into "Next 30 days" and "Later", with reminders and a **Renew** button that rolls the date forward.

</details>

<details>
<summary><b>Accounts, sync and Google Calendar</b></summary>

- Email and password accounts. Each account has its own private data.
- Offline-first: the app works from local storage and syncs to the server when online.
- When offline, a bar shows how many changes are waiting, when it last synced, and a **Sync now** button. Files attached offline are queued. On Android, changes are sent in the background once the network is back.
- Two-level merge, so items added on two phones at the same time both survive.
- Data from the older browser-only version is moved into the account on first sign-in. A backup copy stays in the browser.
- **Google Calendar**, made safe:
  - Lifora writes only to its own "Lifora" calendar, never to your main one.
  - Starts in review mode: you see a preview of what would change before anything is sent.
  - Pause at any time, undo the last sync, or remove everything Lifora added.

> [!IMPORTANT]
> Google Calendar sync needs a Google OAuth client set up by the app owner. See [Environment variables](#environment-variables).

</details>

<details>
<summary><b>Export and backup</b></summary>

- **Excel workbook** with up to 16 sheets: tasks, bills, expenses, income, subscriptions, budgets, savings, owed, groups, trading, assets, renewals, habits, goals and net worth. Empty lists are left out.
- **PDF reports**: month summary, task list and net worth, with the rupee sign.
- A gentle reminder to back up now and then.
- The Excel and PDF libraries load only when you export, so the app stays small.

</details>

<details>
<summary><b>Notifications and morning summary</b></summary>

- Web push notifications for tasks, deadlines, bills, budgets, renewals, maintenance and habits.
- A morning summary with what is on today and how much money is left this month. Tapping it opens the Today screen.
- Notifications can be snoozed for an hour or until tomorrow.
- A server job runs every 15 minutes. Every notification has a key, so it is never sent twice.
- Follow-up reminders for tasks you are waiting on, and a push on the 1st with last month's report.

</details>

<details id="settings">
<summary><b>Settings</b></summary>

- **Buffer days:** how many days before a deadline a task aims to be finished. Default 2, up to 30.
- **Life area nudge:** a one-line reminder about a neglected life area on Home. On by default.
- **Stretch Auto-plan lengths:** off by default. See [Tasks](#tasks).
- **Monthly report push:** on by default. Sends last month's report on the 1st.

</details>

<details id="installable-and-fast">
<summary><b>Installable and fast</b></summary>

- Installable PWA with a service worker; repeat visits load from cache.
- Preact instead of React at runtime: about 52 KB gzipped first-load JavaScript (it was 127 KB with React, before all the newer features).
- Lazy-loaded pages and an inline prefetch of account data in `index.html`. Export libraries (about 170 KB) load only on demand.

| Measurement (phone, Slow 4G, 4x CPU slowdown) | Before | After |
| :--- | ---: | ---: |
| First paint | 1.3 s | 0.6 s |
| Ready to use | 1.8 s | 1.35 s |
| Repeat visit | 1.7 s | 0.7 s |

</details>

---

## Screenshots

> [!NOTE]
> All screenshots use the app's built-in sample data. No real personal data is shown.

### Desktop

<img src="docs/screenshots/desktop/home.png" alt="Home on desktop" width="100%">
<p align="center"><sub>Home: plain-words box, month snapshot, goals, budgets to watch, and the Today panel</sub></p>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/today.png" alt="Morning summary"><p align="center"><sub>Morning summary from Home</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/calendar.png" alt="Calendar week view"><p align="center"><sub>Calendar, week view with task panel</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/tasks.png" alt="Tasks"><p align="center"><sub>Tasks with repeats, deadlines and status</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/track.png" alt="Habits"><p align="center"><sub>Habits with streaks and heatmap</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/money.png" alt="Money overview"><p align="center"><sub>Money overview with cash flow and Beyond spending</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/money-networth.png" alt="Net worth"><p align="center"><sub>Net worth with monthly history</sub></p></td>
</tr>
</table>

<details>
<summary><b>More desktop screenshots</b></summary>
<br>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/money-groups.png" alt="Trip group"><p align="center"><sub>Groups: a trip with quick add and settle up</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/money-trading.png" alt="Trading journal"><p align="center"><sub>Trading journal and stats</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/money-owed.png" alt="Money owed"><p align="center"><sub>Owed: who owes you and who you owe</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/money-budgets.png" alt="Budgets"><p align="center"><sub>Budgets with warnings</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/goals.png" alt="Goals"><p align="center"><sub>Goals linking savings, tasks and habits</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/renewals.png" alt="Renewals"><p align="center"><sub>Renewals with Renew buttons</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/calendar-month.png" alt="Calendar month view"><p align="center"><sub>Calendar, month view</sub></p></td>
<td width="50%"><img src="docs/screenshots/desktop/money-report.png" alt="Money report"><p align="center"><sub>Monthly money report</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/assets.png" alt="Assets"><p align="center"><sub>Assets with maintenance status</sub></p></td>
</tr>
</table>

</details>

### Phone

| Home | Today | Calendar | Tasks |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/mobile/home.png" alt="Home on phone" width="190"> | <img src="docs/screenshots/mobile/today.png" alt="Today on phone" width="190"> | <img src="docs/screenshots/mobile/calendar.png" alt="Calendar on phone" width="190"> | <img src="docs/screenshots/mobile/tasks.png" alt="Tasks on phone" width="190"> |

<details>
<summary><b>More phone screenshots</b></summary>
<br>

| More sheet | Habits | Money | Net worth |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/mobile/more.png" alt="More sheet on phone" width="190"> | <img src="docs/screenshots/mobile/track.png" alt="Habits on phone" width="190"> | <img src="docs/screenshots/mobile/money.png" alt="Money on phone" width="190"> | <img src="docs/screenshots/mobile/money-networth.png" alt="Net worth on phone" width="190"> |

| Trip group | Trading | Renewals | Calendar month |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/mobile/money-groups.png" alt="Trip group on phone" width="190"> | <img src="docs/screenshots/mobile/money-trading.png" alt="Trading on phone" width="190"> | <img src="docs/screenshots/mobile/renewals.png" alt="Renewals on phone" width="190"> | <img src="docs/screenshots/mobile/calendar-month.png" alt="Calendar month on phone" width="190"> |

| Money report | Assets |
| :---: | :---: |
| <img src="docs/screenshots/mobile/money-report.png" alt="Money report on phone" width="190"> | <img src="docs/screenshots/mobile/assets.png" alt="Assets on phone" width="190"> |

</details>

---

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Frontend | TypeScript, Preact (through React-compatible aliases), Vite 7 |
| Styling | Plain CSS (`src/minimal.css` and `src/motion.css` on top of older theme files, plus a CSS file per page), Inter via `@fontsource-variable/inter` |
| Spreadsheet import | `read-excel-file` for Excel, built-in CSV parser |
| Export | `write-excel-file` for Excel, `jspdf` and `jspdf-autotable` for PDF (loaded on demand) |
| Voice | Browser Web Speech API (`en-IN`), no server |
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
- **Shared logic.** The core rules live in pure TypeScript in `src/lib/`: reminder engine, schedule, calendar, finance and budgets, ledger (owed, groups, trades), net worth, renewals, goals, plain-words parser (`quick.ts`), morning summary (`brief.ts`), export, sync and offline outbox, habits, focus, review, search and auto-schedule. The UI, the server and the tests all use the same code.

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
├── public/                   icons, web app manifest and shortcut icons
├── server-tests/             API tests (run against PGlite)
├── src/
│   ├── lib/                  pure logic and unit tests (*.test.ts)
│   ├── pages/                Home, Today, Calendar, Tasks, Plans, Track, Goals, Money,
│   │                         NetWorth, MoneyPeople (Owed, Groups), Trading, Assets,
│   │                         Renewals, ExportModals, More, Login
│   ├── App.tsx, Root.tsx     app, navigation, sign-in gate
│   ├── Shell.tsx             sidebar, phone tab bar and More sheet, Today / Focus panel
│   ├── QuickAdd.tsx          plain-words box with preview card
│   ├── voice.tsx             voice entry and mic permission
│   ├── Guide.tsx, tips.ts    first-run guide and empty-page tips
│   ├── inputs.tsx            the app's own time, length, date, amount and number inputs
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

Open the address Vite prints (usually `http://localhost:5173`), create an account, and tap **Try with sample data** in the welcome guide to explore.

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

There are **482 tests** in 40 files:

| Suite | Covers |
| :--- | :--- |
| `src/lib/*.test.ts` | Reminder engine, plans and import, calendar, sync and offline merge, plain-words parser, voice, morning summary, budgets, ledger (owed, groups, trades), net worth, renewals, goals, Excel and PDF export, guide, inputs, manifest shortcuts |
| `server-tests/*.test.ts` | Signup, login, rate limiting, per-user data, push, attachments, cron, Google Calendar sync |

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
| `GET` `POST` | `/google/{action}` | Status, connect, OAuth callback, preview, start, sync, pause, undo, remove, disconnect |
| `GET` `POST` `DELETE` | `/attachments` | Task attachments |
| `GET` | `/cron` | Scheduled job: due reminders and Google sync |

---

## Version history

The git history follows the app's real releases. Up to Minimal each version is one commit; after that each change is a pull request.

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
| 2026-12-15 | **Inputs** (#10) | The app's own time, length, date, amount and number inputs. |
| 2026-12-15 | **Safe Google sync** (#11) | Own calendar, review before sending, pause, undo and remove all. |
| 2026-12-15 | **No pop-ups** (#12) | The app's own confirm boxes, menus, colour picker and tooltips; motion and fluid sizes. |
| 2026-12-15 | **Page add buttons** (#13, #14) | Each page has its own add button; switch to a new version right after a deploy. |
| 2026-12-15 | **People and trading** (#15, #16) | Money tabs Owed, Groups (with "Just me" groups), Savings and Trading. |
| 2026-12-16 | **Eleven features** (#17) | Plain words, voice, morning summary, shortcuts, smarter budgets, net worth, renewals, goals, offline bar, Excel and PDF export, first-run guide. |
| 2026-12-16 | **Mobile pass** (#18) | Phone tab bar with More, fitting stats, fading tab rows, matching button labels, fixes at all screen sizes. |
| 2026-12-18 | **Lifora** | The app was called Remember until now. It is now Lifora, with a new logo: four petals (tasks, time, money and habits) joined at one centre. Saved data, sign-ins and the Google calendar carry over. |

The `pixel-theme` branch keeps an experimental pixel-art design that was never released.

---

## Roadmap

- [x] Local-first MVP with tasks, assets and money
- [x] Schedule import from CSV and Excel
- [x] Calendar with drag and drop
- [x] Accounts and cloud sync
- [x] Push reminders, habits, focus timer, bills and goals
- [x] Minimal redesign
- [x] Owed, trip groups and trading journal
- [x] Plain words, voice, net worth, renewals, goals, Excel and PDF export
- [x] Phone tab bar and mobile pass
- [ ] Finish Google Calendar setup in production (OAuth client and consent screen)
- [ ] Reminders for money owed by its pay-back date
- [ ] Share lists and plans with family members
- [ ] Restore from a backup file
- [ ] Photo capture for receipts and asset documents
- [ ] Notification actions (mark done, snooze) and home screen widgets

---

## License

Private project. All rights reserved. Please ask before reusing the code.

<div align="center">
<sub>Built with Preact, Vite, Vercel and Neon.</sub>
</div>
