# ThaliCount — PG Food Management PWA

ThaliCount is a mobile-first, installable Progressive Web App (PWA) for Paying Guest (PG) food management in India (**Timezone: `Asia/Kolkata`**). Renters opt out of meals before IST cut-off times so PG owners cook the right quantity without exposing individual renter opt-outs or away schedules.

## Key Features

- **Multi-PG Structure**: Each PG has one owner, multiple buildings, and one shared kitchen/menu.
- **Role-Based Workspaces**:
  - **Admin**: Add, edit, and archive PGs; create and assign each PG's owner login.
  - **Owner**: Manage buildings and renters (edit, archive, move between buildings), share an invite link for renter registration, approve/reject signups, edit the 7-day menu, configure IST cut-off times, view total + building-wise counts and away headcount (number only), copy WhatsApp-formatted counts, and create editable layered SVG Menu Board Posters.
  - **Renter**: View daily menu and meal status, opt out or back into single meals before cut-off, set whole-month opt-outs with optional next-month repeat, and lock from–to away dates.
- **Strict Rules & Privacy**:
  - Every meal defaults to opted in.
  - Default cut-offs (IST): Breakfast 9 PM previous day, Lunch 8 AM, Dinner 2 PM — enforced server-side.
  - Priority: `Away dates` → `Single-day choice` (overrides monthly opt-out) → `Monthly opt-out` → `Default (opted in)`.
  - Archive-only records (`archived_at`) keep historical counts unchanged.
  - Owners never see who skipped a meal or who is away; counts are aggregated strictly on the server.
- **Installable PWA**: Web App Manifest, Service Worker (`vite-plugin-pwa`), iOS & Android PNG icons, offline indicator, and in-app install prompt.

## Database & Migrations

- **Live AI Studio Database**: Cloud SQL for PostgreSQL via Drizzle ORM (`src/db/schema.ts`, `src/db/drizzle.config.ts`, `src/db/index.ts`) and Firebase Authentication.
- **Supabase / Standalone PostgreSQL Migration**:
  - `supabase/migrations/001_init.sql` — Tables, indexes, strict Row Level Security (RLS) policies, and `public.get_pg_meal_counts(p_pg_id, p_target_date)` (`SECURITY DEFINER`) server function.
  - `supabase/seed.sql` — Standalone seed SQL for 1 PG, 2 buildings, and 10 renters.

### Seed Data (Auto-seeded on first sign-in)
- **1 PG**: Saffron Residency PG (Bengaluru)
- **2 Buildings**: Building A, Building B
- **10 Approved Renters** + 1 Pending invite registration for testing approvals
- **7-Day Indian PG Menu**: Breakfast, Lunch, and Dinner across Sunday–Saturday

## Local Setup & Commands

1. Copy `.env.example` to `.env` and populate your PostgreSQL (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) and optional `GEMINI_API_KEY` values.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Push Drizzle schema to PostgreSQL:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. Run unit tests (priority rule, IST cut-off locking, counts, WhatsApp formatting):
   ```bash
   npm test
   ```
5. Start the development server on port 3000:
   ```bash
   npm run dev
   ```
6. Build and run production bundle:
   ```bash
   npm run build
   npm start
   ```

## Deploying with Supabase

If deploying outside AI Studio directly to Supabase:
1. Create a Supabase project and run `supabase/migrations/001_init.sql` in the SQL Editor (or `supabase db push`).
2. Optionally load `supabase/seed.sql`.
3. RLS policies block direct owner reads on `meal_overrides`, `monthly_opt_outs`, and `away_dates`; call `SELECT public.get_pg_meal_counts(pg_id, 'YYYY-MM-DD')` for owner headcounts.
