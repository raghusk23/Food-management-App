import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  awayDates,
  buildings,
  mealOverrides,
  menuItems,
  monthlyOptOuts,
  pgs,
  renters,
  users,
} from './schema.ts';
import { addDaysToDateStr, getISTParts } from '../lib/mealRules.ts';

const SEED_MENU: Array<{ dayOfWeek: number; mealType: 'breakfast' | 'lunch' | 'dinner'; dishes: string[] }> = [
  // Sunday (0)
  { dayOfWeek: 0, mealType: 'breakfast', dishes: ['Masala Dosa', 'Coconut Chutney', 'Sambar', 'Filter Coffee'] },
  { dayOfWeek: 0, mealType: 'lunch', dishes: ['Veg Dum Biryani', 'Boondi Raita', 'Mirchi Ka Salan', 'Gulab Jamun'] },
  { dayOfWeek: 0, mealType: 'dinner', dishes: ['Phulka', 'Paneer Butter Masala', 'Jeera Rice', 'Dal Tadka'] },
  // Monday (1)
  { dayOfWeek: 1, mealType: 'breakfast', dishes: ['Idli & Medu Vada', 'Sambar', 'Peanut Chutney', 'Tea'] },
  { dayOfWeek: 1, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Rajma Masala', 'Aloo Gobi', 'Curd'] },
  { dayOfWeek: 1, mealType: 'dinner', dishes: ['Chapati', 'Dal Fry', 'Bhindi Do Pyaza', 'Steamed Rice'] },
  // Tuesday (2)
  { dayOfWeek: 2, mealType: 'breakfast', dishes: ['Kanda Poha', 'Upma', 'Boiled Sprouts', 'Tea'] },
  { dayOfWeek: 2, mealType: 'lunch', dishes: ['Chapati', 'Sambar Rice', 'Cabbage Poriyal', 'Rasam', 'Buttermilk'] },
  { dayOfWeek: 2, mealType: 'dinner', dishes: ['Poori', 'Chana Masala', 'Lemon Rice', 'Onion Salad'] },
  // Wednesday (3)
  { dayOfWeek: 3, mealType: 'breakfast', dishes: ['Aloo Paratha', 'Curd', 'Mango Pickle', 'Masala Chai'] },
  { dayOfWeek: 3, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Dal Palak', 'Mix Veg Kadai', 'Papad'] },
  { dayOfWeek: 3, mealType: 'dinner', dishes: ['Chapati', 'Egg Curry / Matar Paneer', 'Ghee Rice', 'Tomato Rasam'] },
  // Thursday (4)
  { dayOfWeek: 4, mealType: 'breakfast', dishes: ['Rava Idli', 'Vegetable Sagu', 'Coconut Chutney', 'Coffee'] },
  { dayOfWeek: 4, mealType: 'lunch', dishes: ['Chapati', 'Steamed Rice', 'Kadhi Pakora', 'Jeera Aloo', 'Curd'] },
  { dayOfWeek: 4, mealType: 'dinner', dishes: ['Chapati', 'Dal Makhani', 'Veg Pulao', 'Cucumber Raita'] },
  // Friday (5)
  { dayOfWeek: 5, mealType: 'breakfast', dishes: ['Set Dosa', 'Veg Kurma', 'Tomato Chutney', 'Filter Coffee'] },
  { dayOfWeek: 5, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Chole', 'Beans Thoran', 'Buttermilk'] },
  { dayOfWeek: 5, mealType: 'dinner', dishes: ['Chapati', 'Malai Kofta', 'Steamed Rice', 'Moong Dal'] },
  // Saturday (6)
  { dayOfWeek: 6, mealType: 'breakfast', dishes: ['Pongal & Vada', 'Gotsu', 'Coconut Chutney', 'Tea'] },
  { dayOfWeek: 6, mealType: 'lunch', dishes: ['Bisi Bele Bath', 'Kara Boondi', 'Curd Rice', 'Pickle'] },
  { dayOfWeek: 6, mealType: 'dinner', dishes: ['Chapati', 'Veg Fried Rice', 'Gobi Manchurian', 'Dal Tadka'] },
];

const SEED_RENTERS = [
  { name: 'Arjun Menon', phone: '+91 99001 10001', email: 'arjun.menon@example.in', building: 'Building A', room: 'A-101' },
  { name: 'Priya Nair', phone: '+91 99001 10002', email: 'priya.nair@example.in', building: 'Building A', room: 'A-102' },
  { name: 'Rohan Kulkarni', phone: '+91 99001 10003', email: 'rohan.kulkarni@example.in', building: 'Building A', room: 'A-201' },
  { name: 'Ananya Iyer', phone: '+91 99001 10004', email: 'ananya.iyer@example.in', building: 'Building A', room: 'A-204' },
  { name: 'Vikram Reddy', phone: '+91 99001 10005', email: 'vikram.reddy@example.in', building: 'Building A', room: 'A-301' },
  { name: 'Sneha Deshmukh', phone: '+91 99001 10006', email: 'sneha.deshmukh@example.in', building: 'Building A', room: 'A-302' },
  { name: 'Karthik Sharma', phone: '+91 99001 10007', email: 'karthik.sharma@example.in', building: 'Building B', room: 'B-101' },
  { name: 'Meera Joshi', phone: '+91 99001 10008', email: 'meera.joshi@example.in', building: 'Building B', room: 'B-104' },
  { name: 'Aditya Verma', phone: '+91 99001 10009', email: 'aditya.verma@example.in', building: 'Building B', room: 'B-202' },
  { name: 'Divya Krishnan', phone: '+91 99001 10010', email: 'divya.krishnan@example.in', building: 'Building B', room: 'B-205' },
];

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently seeds 1 PG, 2 Buildings, 10 approved Renters, a full 7-day Indian PG menu,
 * plus realistic sample meal overrides, monthly opt-outs, and away dates.
 * Invoked lazily on first authenticated API request (never on server startup).
 */
export async function ensureSeedData(): Promise<void> {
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

  const [ownerUser] = await db
    .insert(users)
    .values({
      uid: 'seed-owner-saffron',
      email: 'owner@saffronpg.in',
      name: 'Suresh Shetty',
      phone: '+91 98450 11223',
      role: 'owner',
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

  // Add realistic privacy-protected meal preferences so counts differ across meals
  const todayIST = getISTParts().dateStr;
  const tomorrowIST = addDaysToDateStr(todayIST, 1);
  const currentYM = todayIST.slice(0, 7);

  if (insertedRenters.length >= 10) {
    // Renter 2: Monthly breakfast opt-out with repeat next month
    await db.insert(monthlyOptOuts).values({
      renterId: insertedRenters[1].id,
      yearMonth: currentYM,
      mealType: 'breakfast',
      repeatNextMonth: true,
    });

    // Renter 5: Monthly lunch opt-out (office cafeteria)
    await db.insert(monthlyOptOuts).values({
      renterId: insertedRenters[4].id,
      yearMonth: currentYM,
      mealType: 'lunch',
      repeatNextMonth: false,
    });

    // Renter 8: Away for 3 days starting today
    await db.insert(awayDates).values({
      renterId: insertedRenters[7].id,
      startDate: todayIST,
      endDate: addDaysToDateStr(todayIST, 2),
    });

    // Renter 3: Opted out of dinner tomorrow
    await db.insert(mealOverrides).values({
      renterId: insertedRenters[2].id,
      mealDate: tomorrowIST,
      mealType: 'dinner',
      optedIn: false,
    });

    // Renter 2: Single-day breakfast opt-in tomorrow (overrides monthly opt-out!)
    await db.insert(mealOverrides).values({
      renterId: insertedRenters[1].id,
      mealDate: tomorrowIST,
      mealType: 'breakfast',
      optedIn: true,
    });
  }

  // Ensure initial admin email is recognized if already created
  const adminEmail = 'skarnoolraghavendra@gmail.com';
  const existingAdmin = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);
  if (existingAdmin.length > 0 && existingAdmin[0].role !== 'admin') {
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, existingAdmin[0].id));
  }
}
