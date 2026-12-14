# Remember – life management app (MVP)

Local-first web app: tasks, assets with km/hours + date based maintenance, subscriptions, reminders, money summary.
Data is stored in the browser (localStorage). Built with Vite + React + TypeScript.

## Run locally
    npm install
    npm run dev

## Test
    npm test

## Deploy to Vercel
    npx vercel deploy --prod
(Framework preset: Vite, build command `npm run build`, output `dist`.)

## Accounts and Neon database

- Data is stored per user in Postgres on Neon (`users`, `user_state` tables, created automatically on first request).
- API (Vercel Functions in `api/`): `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`, `GET|PUT /api/state`.
- Production needs `DATABASE_URL` (added automatically when a Neon database is connected in Vercel > Storage). `AUTH_SECRET` is optional; without it a random signing key is generated and kept in the database.
- Local dev: `npm run dev` runs the API too, using an in-process Postgres (PGlite) in `.local-db/` unless `DATABASE_URL` is set.
- Old browser-only data (`remember.v1` in localStorage) is moved into the account on first sign-in; a copy stays as `remember.v1.backup`.
