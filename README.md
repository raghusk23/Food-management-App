# ThaliCount — PG Food Management PWA

ThaliCount is a mobile-first, installable Progressive Web App (PWA) for Paying Guest (PG) food management in India (**Timezone: `Asia/Kolkata`**). Renters opt out of meals before IST cut-off times so PG owners cook the right quantity without exposing individual renter opt-outs or away schedules.

## Key Features

- **Unified Dual-Portal Login Panel**:
  - **User Login** (Renters & PG Owners): Supports **Continue with Google**, **Email & Password** sign-in, and **New Renter Sign Up** with optional PG Invite Code verification.
  - **Admin Login** (PG Network Admin): Dedicated Indigo-accented portal supporting **Admin Sign in with Google** and **Admin Email & Password** with strict server-side `admin` role verification.
  - **Account Security**: Signed-in users (including Google Sign-In users) can set or change an account password at any time.
- **Multi-PG Structure**: Each PG has one owner, multiple buildings, and one shared kitchen/menu.
- **Role-Based Workspaces**:
  - **Admin**: Executive network KPI strip, search/filter PGs with live today's meal counts, add/edit/archive PGs, provision owner logins (Google email & optional password), audit activity feed, and preview owner/renter workspaces.
  - **Owner**: Manage buildings and renters (search, dietary tags, CSV export, approve/reject signups, move between buildings, archive), share invite link or WhatsApp invite, edit the 7-day menu, publish Dining Hall Notices, configure IST cut-off times, view total + building-wise + dietary counts, 7-day demand forecast chart, anonymous meal feedback pulse, copy/send WhatsApp-formatted counts, and create editable layered SVG Menu Board Posters.
  - **Renter**: View kitchen notices, zero-waste impact & dietary preference, daily menu with live IST cut-off countdowns, full 7-day menu modal, opt out/in for single meals before cut-off, set whole-month opt-outs with visual month status calendar & next-month repeat, lock from–to away dates, and submit 100% anonymous meal ratings & feedback.
- **Strict Rules & Privacy**:
  - Every meal defaults to opted in.
  - Default cut-offs (IST): Breakfast 9 PM previous day, Lunch 8 AM, Dinner 2 PM — enforced server-side.
  - Priority: `Away dates` → `Single-day choice` (overrides monthly opt-out) → `Monthly opt-out` → `Default (opted in)`.
  - Archive-only records (`archived_at`) keep historical counts unchanged.
  - Owners never see who skipped a meal, who is away, or who submitted meal feedback; counts and ratings are aggregated strictly on the server.
- **Installable PWA**: Web App Manifest, Service Worker (`vite-plugin-pwa`), iOS & Android PNG icons, offline indicator, and in-app install prompt.

## Database & Migrations

- **PostgreSQL / Cloud SQL / Supabase**: Powered by Drizzle ORM (`src/db/schema.ts`, `src/db/drizzle.config.ts`, `src/db/index.ts`) when `SQL_HOST`/`SQL_DB_NAME` or `DATABASE_URL` is configured, with automatic local JSON persistence fallback (`.thalicount-local-db.json`) for zero-config local development.
- **Supabase / Standalone PostgreSQL Migration**:
  - `supabase/migrations/001_init.sql` — Tables, indexes, strict Row Level Security (RLS) policies, and `public.get_pg_meal_counts(p_pg_id, p_target_date)` (`SECURITY DEFINER`) server function.
  - `supabase/seed.sql` — Standalone seed SQL for 1 PG, 2 buildings, and 10 renters.

### Seed Data (Auto-seeded on first run)
- **1 PG**: Saffron Residency PG (Bengaluru) · Invite code `saffron-koramangala-2026`
- **2 Buildings**: Building A, Building B
- **10 Approved Renters** + 1 Pending invite registration for testing approvals
- **7-Day Indian PG Menu**, Dining Hall Notices, and sample anonymized meal feedback
- **Demo Accounts** (available via the Login Panel's quick-fill helper alongside Google Sign-In):
  - **Admin**: `admin@thalicount.in` / `Admin@2026` (plus Google admin email)
  - **Owner**: `owner@saffronpg.in` / `Owner@2026`
  - **Renter**: `arjun.menon@example.in` / `Renter@2026`

## Local Setup & Commands

1. (Optional) Copy `.env.example` to `.env` and populate PostgreSQL (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, or `DATABASE_URL`), `SESSION_SECRET`, and optional `GEMINI_API_KEY` values. If PostgreSQL variables are omitted, ThaliCount automatically runs with a local `.thalicount-local-db.json` store.
2. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
3. Push Drizzle schema to PostgreSQL (when using PostgreSQL):
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. Run unit tests (priority rule, IST cut-off locking, dietary counts, WhatsApp formatting, password hashing & session tokens):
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
3. RLS policies block direct owner reads on `meal_overrides`, `monthly_opt_outs`, `away_dates`, and `meal_feedback`; call `SELECT public.get_pg_meal_counts(pg_id, 'YYYY-MM-DD')` for owner headcounts.
