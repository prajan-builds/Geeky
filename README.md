# Geeky — Personal Productivity Hub

Geeky is a local-first productivity workspace for tasks, habits, focus sessions, planning, goals and personal analytics.

## Current status

The repository contains the original productivity application and an initial Vite/React project scaffold. The current application persists data in the browser's localStorage. Supabase authentication and cloud synchronization are planned foundations and are **not yet connected to the UI**. There is not yet a native Android app.

See [AUDIT.md](./AUDIT.md) for the current code audit, risks and implementation roadmap.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Production build

```bash
npm run build
npm run preview
```

## Environment variables

Copy `.env.example` to `.env.local` when cloud integration is implemented.

Only public client configuration belongs in browser-exposed `VITE_*` variables. Never put a Supabase `service_role` key, database password, or AI provider secret in client-side code or GitHub.

## Supabase foundation

The initial schema is in `supabase/migrations/0001_workspace_storage.sql`. It creates one JSONB workspace row per authenticated user and enables row-level security. Apply it only to a Supabase project you control. The current UI does not yet use this table.

## Data safety

The existing app stores workspace data in the current browser profile. Export a JSON backup before testing major changes or clearing browser data. The initial Phase 1 migration attempts to preserve legacy local data.

## Project structure

- `personal_productivity_hub_complete.tsx` — original application UI and local-first domain logic.
- `src/main.tsx` — React application entry point.
- `src/styles.css` — Tailwind base styles.
- `supabase/migrations/` — database schema migrations.
- `AUDIT.md` — findings and next development steps.


## Supabase configuration (foundation)

The Supabase client and workspace data helpers are included, but the application UI is not yet wired to authentication or automatic sync.

1. Copy `.env.example` to `.env.local` in the project root.
2. Set the values:
   ```env
   VITE_SUPABASE_URL=https://ieygdqowyhtsxrahbwxw.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```
3. In Supabase, open **SQL Editor**, paste and run `supabase/migrations/0001_workspace_storage.sql`.
4. Restart the Vite dev server after changing environment variables.

The publishable key is intended for browser use. Never put a secret/service-role key or database password in a `VITE_*` variable or commit it to Git.

Current scope: client initialization and user-scoped workspace read/write helpers are present. Sign-up/sign-in screens, session handling in the app, automatic conflict-safe sync, and Android packaging remain future implementation steps.
