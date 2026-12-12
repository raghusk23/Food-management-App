import { eq } from 'drizzle-orm';
import { db, hasPostgresConfig } from './index.ts';
import {
  auditLogs,
  awayDates,
  buildings,
  kitchenNotices,
  mealFeedback,
  mealOverrides,
  menuItems,
  monthlyOptOuts,
  pgs,
  renters,
  users,
} from './schema.ts';
import { addDaysToDateStr, getISTParts } from '../lib/mealRules.ts';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_OWNER_EMAIL,
  getSeedPasswords,
  INITIAL_ADMIN_EMAIL,
  SEED_MENU,
  SEED_NOTICES,
  SEED_RENTERS,
} from './seedData.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently seeds Admin, Owner, 1 PG, 2 Buildings, 10 approved Renters,
 * 1 pending invite registration, a full 7-day Indian PG menu, notices,
 * sample meal overrides, monthly opt-outs, away dates, and anonymized feedback.
 */
export async function ensureSeedData(): Promise<void> {
  if (!hasPostgresConfig()) return;
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const existingPgs = await db.select({ id: pgs.id }).from(pgs).limit(1);
  if (existingPgs.length > 0) {
    return;
  }

  const passwords = getSeedPasswords();

  await db
    .insert(users)
    .values({
      uid: 'seed-admin-001',
      email: DEMO_ADMIN_EMAIL,
      name: 'Raghavendra Rao',
      phone: '+91 98450 00001',
      role: 'admin',
      passwordHash: passwords.admin,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { role: 'admin' },
    });

  const [ownerUser] = await db
    .insert(users)
    .values({
      uid: 'seed-owner-saffron',
      email: DEMO_OWNER_EMAIL,
      name: 'Suresh Shetty',
      phone: '+91 98450 11223',
      role: 'owner',
      passwordHash: passwords.owner,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { name: 'Suresh Shetty' },
    })
    .returning();

  const [pg] = await db
    .insert(pgs)
    .values({
      name: 'Saffron Residency PG',
      city: 'Bengaluru',
      ownerUserId: ownerUser.id,
      inviteToken: 'saffron-koramangala-2026',
      breakfastCutoffTime: '21:00',
      breakfastCutoffPrevDay: true,
      lunchCutoffTime: '08:00',
      dinnerCutoffTime: '14:00',
    })
    .returning();

  const [buildingA, buildingB] = await db
    .insert(buildings)
    .values([
      { pgId: pg.id, name: 'Building A' },
      { pgId: pg.id, name: 'Building B' },
    ])
    .returning();

  const buildingMap = new Map<string, number>([
    ['Building A', buildingA.id],
    ['Building B', buildingB.id],
  ]);

  const insertedRenters: Array<{ id: number; email: string }> = [];

  for (let i = 0; i < SEED_RENTERS.length; i += 1) {
    const r = SEED_RENTERS[i];
    const [u] = await db
      .insert(users)
      .values({
        uid: `seed-renter-${String(i + 1).padStart(3, '0')}`,
        email: r.email,
        name: r.name,
        phone: r.phone,
        role: 'renter',
        passwordHash: passwords.renter,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: r.name },
      })
      .returning();

    const [renterRow] = await db
      .insert(renters)
      .values({
        pgId: pg.id,
        buildingId: buildingMap.get(r.building)!,
        userId: u.id,
        name: r.name,
        phone: r.phone,
        email: r.email,
        roomNumber: r.room,
        dietPreference: r.dietPreference,
        status: 'approved',
      })
      .returning({ id: renters.id, email: renters.email });

    insertedRenters.push(renterRow);
  }

  // Add 1 pending invite registration so the owner approval queue is immediately demonstrable
  await db.insert(renters).values({
    pgId: pg.id,
    buildingId: buildingB.id,
    name: 'Nikhil Gowda',
    phone: '+91 99001 10099',
    email: 'nikhil.gowda@example.in',
    roomNumber: 'B-301',
    dietPreference: 'veg',
    status: 'pending',
  });

  // Insert full 7-day menu
  const menuRows: Array<{
    pgId: number;
    dayOfWeek: number;
    mealType: string;
    dishName: string;
  }> = [];

  for (const slot of SEED_MENU) {
    for (const dishName of slot.dishes) {
      menuRows.push({
        pgId: pg.id,
        dayOfWeek: slot.dayOfWeek,
        mealType: slot.mealType,
        dishName,
      });
    }
  }
  await db.insert(menuItems).values(menuRows);

  // Kitchen notices
  await db.insert(kitchenNotices).values(
    SEED_NOTICES.map((n) => ({
      pgId: pg.id,
      title: n.title,
      message: n.message,
      category: n.category,
      pinned: n.pinned,
    })),
  );

  // Add realistic privacy-protected meal preferences so counts differ across meals
  const todayIST = getISTParts().dateStr;
  const yesterdayIST = addDaysToDateStr(todayIST, -1);
  const tomorrowIST = addDaysToDateStr(todayIST, 1);
  const currentYM = todayIST.slice(0, 7);

  if (insertedRenters.length >= 10) {
    await db.insert(monthlyOptOuts).values({
      renterId: insertedRenters[1].id,
      yearMonth: currentYM,
      mealType: 'breakfast',
      repeatNextMonth: true,
    });

    await db.insert(monthlyOptOuts).values({
      renterId: insertedRenters[4].id,
      yearMonth: currentYM,
      mealType: 'lunch',
      repeatNextMonth: false,
    });

    await db.insert(awayDates).values({
      renterId: insertedRenters[7].id,
      startDate: todayIST,
      endDate: addDaysToDateStr(todayIST, 2),
    });

    await db.insert(mealOverrides).values({
      renterId: insertedRenters[2].id,
      mealDate: tomorrowIST,
      mealType: 'dinner',
      optedIn: false,
    });

    await db.insert(mealOverrides).values({
      renterId: insertedRenters[1].id,
      mealDate: tomorrowIST,
      mealType: 'breakfast',
      optedIn: true,
    });

    // Seed anonymized meal feedback
    await db.insert(mealFeedback).values([
      {
        pgId: pg.id,
        renterId: insertedRenters[0].id,
        mealDate: yesterdayIST,
        mealType: 'lunch',
        rating: 5,
        tags: 'Fresh & Hot,Great Taste',
        comment: 'Rajma masala and chapatis were super fresh!',
      },
      {
        pgId: pg.id,
        renterId: insertedRenters[3].id,
        mealDate: yesterdayIST,
        mealType: 'dinner',
        rating: 4,
        tags: 'Balanced Spice',
        comment: 'Bhindi was tasty, slightly more curd would be great.',
      },
    ]);
  }

  await db.insert(auditLogs).values({
    actorEmail: DEMO_ADMIN_EMAIL,
    action: 'pg.seeded',
    targetType: 'pg',
    targetId: pg.id,
    summary: 'Initialized Saffron Residency PG (Bengaluru) with 2 buildings and 10 renters.',
  });

  // Ensure initial Google admin email is recognized if already created
  const existingAdmin = await db
    .select()
    .from(users)
    .where(eq(users.email, INITIAL_ADMIN_EMAIL))
    .limit(1);
  if (existingAdmin.length > 0 && existingAdmin[0].role !== 'admin') {
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, existingAdmin[0].id));
  }
}
