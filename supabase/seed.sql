-- ThaliCount Seed Data (Supabase / PostgreSQL standalone SQL)
-- 1 PG (Saffron Residency PG), 2 Buildings (Building A, Building B), 10 Renters, 7-day Indian PG Menu

INSERT INTO public.users (uid, email, name, phone, role) VALUES
  ('seed-admin-001', 'admin@thalicount.in', 'Raghavendra Rao', '+91 98450 00001', 'admin'),
  ('seed-owner-001', 'owner@saffronpg.in', 'Suresh Shetty', '+91 98450 11223', 'owner'),
  ('seed-renter-001', 'arjun.menon@example.in', 'Arjun Menon', '+91 99001 10001', 'renter'),
  ('seed-renter-002', 'priya.nair@example.in', 'Priya Nair', '+91 99001 10002', 'renter'),
  ('seed-renter-003', 'rohan.kulkarni@example.in', 'Rohan Kulkarni', '+91 99001 10003', 'renter'),
  ('seed-renter-004', 'ananya.iyer@example.in', 'Ananya Iyer', '+91 99001 10004', 'renter'),
  ('seed-renter-005', 'vikram.reddy@example.in', 'Vikram Reddy', '+91 99001 10005', 'renter'),
  ('seed-renter-006', 'sneha.deshmukh@example.in', 'Sneha Deshmukh', '+91 99001 10006', 'renter'),
  ('seed-renter-007', 'karthik.sharma@example.in', 'Karthik Sharma', '+91 99001 10007', 'renter'),
  ('seed-renter-008', 'meera.joshi@example.in', 'Meera Joshi', '+91 99001 10008', 'renter'),
  ('seed-renter-009', 'aditya.verma@example.in', 'Aditya Verma', '+91 99001 10009', 'renter'),
  ('seed-renter-010', 'divya.krishnan@example.in', 'Divya Krishnan', '+91 99001 10010', 'renter')
ON CONFLICT (email) DO NOTHING;

INSERT INTO public.pgs (name, city, owner_user_id, invite_token, breakfast_cutoff_time, breakfast_cutoff_prev_day, lunch_cutoff_time, dinner_cutoff_time)
SELECT 'Saffron Residency PG', 'Bengaluru', id, 'saffron-koramangala-2026', '21:00', TRUE, '08:00', '14:00'
FROM public.users WHERE email = 'owner@saffronpg.in'
ON CONFLICT (invite_token) DO NOTHING;

INSERT INTO public.buildings (pg_id, name)
SELECT p.id, b.name
FROM public.pgs p
CROSS JOIN (VALUES ('Building A'), ('Building B')) AS b(name)
WHERE p.invite_token = 'saffron-koramangala-2026'
  AND NOT EXISTS (SELECT 1 FROM public.buildings eb WHERE eb.pg_id = p.id AND eb.name = b.name);
