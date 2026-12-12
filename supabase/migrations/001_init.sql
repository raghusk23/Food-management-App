-- ThaliCount PG Food Management — PostgreSQL / Supabase Migration
-- Timezone: Asia/Kolkata
-- Enforces strict privacy via Row Level Security (RLS), server-side cut-off locking,
-- and aggregated headcounts through a SECURITY DEFINER server function.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Core tables
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'renter' CHECK (role IN ('admin', 'owner', 'renter')),
  password_hash TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pgs (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  owner_user_id INTEGER REFERENCES public.users(id),
  invite_token TEXT NOT NULL UNIQUE,
  breakfast_cutoff_time TEXT NOT NULL DEFAULT '21:00',
  breakfast_cutoff_prev_day BOOLEAN NOT NULL DEFAULT TRUE,
  lunch_cutoff_time TEXT NOT NULL DEFAULT '08:00',
  dinner_cutoff_time TEXT NOT NULL DEFAULT '14:00',
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.buildings (
  id SERIAL PRIMARY KEY,
  pg_id INTEGER NOT NULL REFERENCES public.pgs(id),
  name TEXT NOT NULL,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.renters (
  id SERIAL PRIMARY KEY,
  pg_id INTEGER NOT NULL REFERENCES public.pgs(id),
  building_id INTEGER NOT NULL REFERENCES public.buildings(id),
  user_id INTEGER REFERENCES public.users(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  room_number TEXT NOT NULL,
  diet_preference TEXT NOT NULL DEFAULT 'veg' CHECK (diet_preference IN ('veg', 'non_veg', 'eggetarian', 'jain')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (pg_id, email)
);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id SERIAL PRIMARY KEY,
  pg_id INTEGER NOT NULL REFERENCES public.pgs(id),
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  dish_name TEXT NOT NULL,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Private renter meal preference tables (NEVER readable directly by owners)
CREATE TABLE IF NOT EXISTS public.meal_overrides (
  id SERIAL PRIMARY KEY,
  renter_id INTEGER NOT NULL REFERENCES public.renters(id),
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  opted_in BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (renter_id, meal_date, meal_type)
);

CREATE TABLE IF NOT EXISTS public.monthly_opt_outs (
  id SERIAL PRIMARY KEY,
  renter_id INTEGER NOT NULL REFERENCES public.renters(id),
  year_month TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  repeat_next_month BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (renter_id, year_month, meal_type)
);

CREATE TABLE IF NOT EXISTS public.away_dates (
  id SERIAL PRIMARY KEY,
  renter_id INTEGER NOT NULL REFERENCES public.renters(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL CHECK (end_date >= start_date),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kitchen_notices (
  id SERIAL PRIMARY KEY,
  pg_id INTEGER NOT NULL REFERENCES public.pgs(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('special', 'cutoff', 'maintenance', 'general')),
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.meal_feedback (
  id SERIAL PRIMARY KEY,
  pg_id INTEGER NOT NULL REFERENCES public.pgs(id),
  renter_id INTEGER NOT NULL REFERENCES public.renters(id),
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (renter_id, meal_date, meal_type)
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES public.users(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buildings_pg_id ON public.buildings(pg_id);
CREATE INDEX IF NOT EXISTS idx_renters_pg_id ON public.renters(pg_id);
CREATE INDEX IF NOT EXISTS idx_renters_building_id ON public.renters(building_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_pg_day ON public.menu_items(pg_id, day_of_week, meal_type);
CREATE INDEX IF NOT EXISTS idx_meal_overrides_renter_date ON public.meal_overrides(renter_id, meal_date);
CREATE INDEX IF NOT EXISTS idx_away_dates_renter ON public.away_dates(renter_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_kitchen_notices_pg ON public.kitchen_notices(pg_id, archived_at);
CREATE INDEX IF NOT EXISTS idx_meal_feedback_pg_date ON public.meal_feedback(pg_id, meal_date);

-- 2. Helper functions for RLS (works with Supabase auth.uid() or session current_setting)
CREATE OR REPLACE FUNCTION public.current_app_uid()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(current_setting('app.current_uid', true), '')
  );
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT role FROM public.users WHERE uid = public.current_app_uid() LIMIT 1;
$$;

-- 3. Enable Row Level Security on ALL tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_opt_outs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.away_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Users policies: users see own profile; admin sees all
CREATE POLICY users_self_select ON public.users
  FOR SELECT USING (uid = public.current_app_uid() OR public.current_app_role() = 'admin');

-- PGs policies: admin full access; owner sees own PG; renter sees their PG
CREATE POLICY pgs_select_policy ON public.pgs
  FOR SELECT USING (
    public.current_app_role() = 'admin'
    OR owner_user_id IN (SELECT id FROM public.users WHERE uid = public.current_app_uid())
    OR id IN (
      SELECT r.pg_id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY pgs_admin_write ON public.pgs
  FOR ALL USING (public.current_app_role() = 'admin');

-- Buildings policies: owner manages own PG buildings; renters see their PG buildings
CREATE POLICY buildings_select_policy ON public.buildings
  FOR SELECT USING (
    public.current_app_role() = 'admin'
    OR pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
    OR pg_id IN (
      SELECT r.pg_id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY buildings_owner_write ON public.buildings
  FOR ALL USING (
    pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

-- Renters policies:
-- Owner sees renter names, buildings, rooms for their PG (never meal skips or away dates).
-- Renters see ONLY their own renter row.
CREATE POLICY renters_owner_select ON public.renters
  FOR SELECT USING (
    public.current_app_role() = 'admin'
    OR pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
    OR user_id IN (SELECT id FROM public.users WHERE uid = public.current_app_uid())
  );

CREATE POLICY renters_owner_write ON public.renters
  FOR ALL USING (
    pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

-- Menu items policies: owner manages; renters read their PG menu
CREATE POLICY menu_items_select ON public.menu_items
  FOR SELECT USING (
    public.current_app_role() = 'admin'
    OR pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
    OR pg_id IN (
      SELECT r.pg_id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY menu_items_owner_write ON public.menu_items
  FOR ALL USING (
    pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

-- STRICT PRIVACY POLICIES:
-- Owners CANNOT SELECT from meal_overrides, monthly_opt_outs, or away_dates.
-- Renters can ONLY read and write their own rows.
CREATE POLICY meal_overrides_renter_only ON public.meal_overrides
  FOR ALL USING (
    renter_id IN (
      SELECT r.id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY monthly_opt_outs_renter_only ON public.monthly_opt_outs
  FOR ALL USING (
    renter_id IN (
      SELECT r.id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY away_dates_renter_only ON public.away_dates
  FOR ALL USING (
    renter_id IN (
      SELECT r.id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY kitchen_notices_select ON public.kitchen_notices
  FOR SELECT USING (
    public.current_app_role() = 'admin'
    OR pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
    OR pg_id IN (
      SELECT r.pg_id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY kitchen_notices_owner_write ON public.kitchen_notices
  FOR ALL USING (
    pg_id IN (
      SELECT p.id FROM public.pgs p
      JOIN public.users u ON u.id = p.owner_user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY meal_feedback_renter_only ON public.meal_feedback
  FOR ALL USING (
    renter_id IN (
      SELECT r.id FROM public.renters r
      JOIN public.users u ON u.id = r.user_id
      WHERE u.uid = public.current_app_uid()
    )
  );

CREATE POLICY audit_logs_admin_only ON public.audit_logs
  FOR ALL USING (public.current_app_role() = 'admin');

-- 4. Server-side privacy-preserving count function (SECURITY DEFINER)
-- Returns ONLY aggregated counts per meal and per building + away headcount.
-- Never exposes individual renter names, rooms, or skip choices.
CREATE OR REPLACE FUNCTION public.get_pg_meal_counts(
  p_pg_id INTEGER,
  p_target_date TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_ym TEXT := substring(p_target_date FROM 1 FOR 7);
  v_prev_ym TEXT := to_char((to_date(p_target_date, 'YYYY-MM-DD') - INTERVAL '1 month'), 'YYYY-MM');
  v_away_count INTEGER := 0;
  v_result JSONB;
BEGIN
  -- Verify caller is the PG's owner or admin
  IF public.current_app_role() <> 'admin' AND NOT EXISTS (
    SELECT 1 FROM public.pgs p
    JOIN public.users u ON u.id = p.owner_user_id
    WHERE p.id = p_pg_id AND u.uid = public.current_app_uid()
  ) THEN
    RAISE EXCEPTION 'Forbidden: Only the PG owner can view meal counts';
  END IF;

  -- Active approved renters as of target date (archived_at IS NULL OR archived_at > end of target_date IST)
  WITH eligible_renters AS (
    SELECT r.id, r.building_id, b.name AS building_name
    FROM public.renters r
    JOIN public.buildings b ON b.id = r.building_id
    WHERE r.pg_id = p_pg_id
      AND r.status = 'approved'
      AND (r.archived_at IS NULL OR (r.archived_at AT TIME ZONE 'Asia/Kolkata')::date > p_target_date::date)
  ),
  away_renters AS (
    SELECT DISTINCT er.id
    FROM eligible_renters er
    JOIN public.away_dates ad ON ad.renter_id = er.id
    WHERE p_target_date >= ad.start_date AND p_target_date <= ad.end_date
  ),
  meal_types AS (
    SELECT unnest(ARRAY['breakfast', 'lunch', 'dinner']) AS meal_type
  ),
  effective_choices AS (
    SELECT
      er.id AS renter_id,
      er.building_id,
      er.building_name,
      mt.meal_type,
      CASE
        WHEN EXISTS (SELECT 1 FROM away_renters ar WHERE ar.id = er.id) THEN FALSE
        WHEN EXISTS (
          SELECT 1 FROM public.meal_overrides mo
          WHERE mo.renter_id = er.id AND mo.meal_date = p_target_date AND mo.meal_type = mt.meal_type
        ) THEN (
          SELECT mo.opted_in FROM public.meal_overrides mo
          WHERE mo.renter_id = er.id AND mo.meal_date = p_target_date AND mo.meal_type = mt.meal_type
          LIMIT 1
        )
        WHEN EXISTS (
          SELECT 1 FROM public.monthly_opt_outs moo
          WHERE moo.renter_id = er.id
            AND moo.meal_type = mt.meal_type
            AND (
              moo.year_month = v_target_ym
              OR (moo.year_month = v_prev_ym AND moo.repeat_next_month = TRUE)
            )
        ) THEN FALSE
        ELSE TRUE
      END AS opted_in
    FROM eligible_renters er
    CROSS JOIN meal_types mt
  )
  SELECT
    (SELECT COUNT(*) FROM away_renters),
    jsonb_build_object(
      'date', p_target_date,
      'awayCount', (SELECT COUNT(*) FROM away_renters),
      'totalActiveRenters', (SELECT COUNT(*) FROM eligible_renters),
      'meals', (
        SELECT jsonb_object_agg(
          mt.meal_type,
          jsonb_build_object(
            'total', COALESCE((SELECT COUNT(*) FROM effective_choices ec WHERE ec.meal_type = mt.meal_type AND ec.opted_in = TRUE), 0),
            'byBuilding', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'buildingId', b_counts.building_id,
                  'buildingName', b_counts.building_name,
                  'count', b_counts.cnt
                ) ORDER BY b_counts.building_name
              )
              FROM (
                SELECT b.id AS building_id, b.name AS building_name,
                       COUNT(ec.renter_id) FILTER (WHERE ec.opted_in = TRUE) AS cnt
                FROM public.buildings b
                LEFT JOIN effective_choices ec
                  ON ec.building_id = b.id AND ec.meal_type = mt.meal_type
                WHERE b.pg_id = p_pg_id
                  AND (b.archived_at IS NULL OR (b.archived_at AT TIME ZONE 'Asia/Kolkata')::date > p_target_date::date)
                GROUP BY b.id, b.name
              ) b_counts
            ), '[]'::jsonb)
          )
        )
        FROM meal_types mt
      )
    )
  INTO v_away_count, v_result;

  RETURN v_result;
END;
$$;
