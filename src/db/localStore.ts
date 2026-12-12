import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  addDaysToDateStr,
  computePgMealCounts,
  getDayOfWeekFromDateStr,
  getISTParts,
  getPreviousYearMonth,
  isMealLocked,
  MEAL_TYPES,
  normalizeDietPreference,
  resolveMealStatus,
  type CutoffConfig,
  type DietPreference,
  type MealType,
} from '../lib/mealRules.ts';
import { hashPassword, verifyPassword } from '../lib/sessionToken.ts';
import {
  aggregateFeedbackSummary,
  buildWeekForecastFromMaps,
  computeMonthlyOptOutImpact,
} from './aggregators.ts';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_OWNER_EMAIL,
  getSeedPasswords,
  INITIAL_ADMIN_EMAIL,
  SEED_MENU,
  SEED_NOTICES,
  SEED_RENTERS,
} from './seedData.ts';
import type { LoginPortal, NoticeCategory } from '../types/app.ts';

interface LocalUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: 'admin' | 'owner' | 'renter';
  passwordHash: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

interface LocalPg {
  id: number;
  name: string;
  city: string;
  ownerUserId: number | null;
  inviteToken: string;
  breakfastCutoffTime: string;
  breakfastCutoffPrevDay: boolean;
  lunchCutoffTime: string;
  dinnerCutoffTime: string;
  archivedAt: string | null;
  createdAt: string;
}

interface LocalBuilding {
  id: number;
  pgId: number;
  name: string;
  archivedAt: string | null;
  createdAt: string;
}

interface LocalRenter {
  id: number;
  pgId: number;
  buildingId: number;
  userId: number | null;
  name: string;
  phone: string;
  email: string;
  roomNumber: string;
  dietPreference: DietPreference;
  status: 'pending' | 'approved' | 'rejected';
  archivedAt: string | null;
  createdAt: string;
}

interface LocalMenuItem {
  id: number;
  pgId: number;
  dayOfWeek: number;
  mealType: MealType;
  dishName: string;
  archivedAt: string | null;
  createdAt: string;
}

interface LocalMealOverride {
  id: number;
  renterId: number;
  mealDate: string;
  mealType: MealType;
  optedIn: boolean;
  updatedAt: string;
}

interface LocalMonthlyOptOut {
  id: number;
  renterId: number;
  yearMonth: string;
  mealType: MealType;
  repeatNextMonth: boolean;
  updatedAt: string;
}

interface LocalAwayDate {
  id: number;
  renterId: number;
  startDate: string;
  endDate: string;
  createdAt: string;
}

interface LocalKitchenNotice {
  id: number;
  pgId: number;
  title: string;
  message: string;
  category: NoticeCategory;
  pinned: boolean;
  archivedAt: string | null;
  createdAt: string;
}

interface LocalMealFeedback {
  id: number;
  pgId: number;
  renterId: number;
  mealDate: string;
  mealType: MealType;
  rating: number;
  tags: string;
  comment: string;
  createdAt: string;
}

interface LocalAuditLog {
  id: number;
  actorUserId: number | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: number | null;
  summary: string;
  createdAt: string;
}

interface LocalDbState {
  seq: Record<string, number>;
  users: LocalUser[];
  pgs: LocalPg[];
  buildings: LocalBuilding[];
  renters: LocalRenter[];
  menuItems: LocalMenuItem[];
  mealOverrides: LocalMealOverride[];
  monthlyOptOuts: LocalMonthlyOptOut[];
  awayDates: LocalAwayDate[];
  kitchenNotices: LocalKitchenNotice[];
  mealFeedback: LocalMealFeedback[];
  auditLogs: LocalAuditLog[];
}

const DB_FILE_PATH = path.resolve(process.cwd(), '.thalicount-local-db.json');

let memoryState: LocalDbState | null = null;

function nextId(state: LocalDbState, key: string): number {
  const val = (state.seq[key] ?? 0) + 1;
  state.seq[key] = val;
  return val;
}

function persistState(state: LocalDbState) {
  memoryState = state;
  try {
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function buildInitialSeedState(): LocalDbState {
  const nowIso = new Date().toISOString();
  const passwords = getSeedPasswords();
  const state: LocalDbState = {
    seq: {},
    users: [],
    pgs: [],
    buildings: [],
    renters: [],
    menuItems: [],
    mealOverrides: [],
    monthlyOptOuts: [],
    awayDates: [],
    kitchenNotices: [],
    mealFeedback: [],
    auditLogs: [],
  };

  state.users.push({
    id: nextId(state, 'users'),
    uid: 'seed-admin-001',
    email: DEMO_ADMIN_EMAIL,
    name: 'Raghavendra Rao',
    phone: '+91 98450 00001',
    role: 'admin',
    passwordHash: passwords.admin,
    lastLoginAt: null,
    createdAt: nowIso,
  });

  const ownerId = nextId(state, 'users');
  state.users.push({
    id: ownerId,
    uid: 'seed-owner-saffron',
    email: DEMO_OWNER_EMAIL,
    name: 'Suresh Shetty',
    phone: '+91 98450 11223',
    role: 'owner',
    passwordHash: passwords.owner,
    lastLoginAt: null,
    createdAt: nowIso,
  });

  const pgId = nextId(state, 'pgs');
  state.pgs.push({
    id: pgId,
    name: 'Saffron Residency PG',
    city: 'Bengaluru',
    ownerUserId: ownerId,
    inviteToken: 'saffron-koramangala-2026',
    breakfastCutoffTime: '21:00',
    breakfastCutoffPrevDay: true,
    lunchCutoffTime: '08:00',
    dinnerCutoffTime: '14:00',
    archivedAt: null,
    createdAt: nowIso,
  });

  const buildingAId = nextId(state, 'buildings');
  const buildingBId = nextId(state, 'buildings');
  state.buildings.push(
    { id: buildingAId, pgId, name: 'Building A', archivedAt: null, createdAt: nowIso },
    { id: buildingBId, pgId, name: 'Building B', archivedAt: null, createdAt: nowIso },
  );

  const insertedRenters: LocalRenter[] = [];
  for (let i = 0; i < SEED_RENTERS.length; i += 1) {
    const r = SEED_RENTERS[i];
    const uidNum = nextId(state, 'users');
    state.users.push({
      id: uidNum,
      uid: `seed-renter-${String(i + 1).padStart(3, '0')}`,
      email: r.email,
      name: r.name,
      phone: r.phone,
      role: 'renter',
      passwordHash: passwords.renter,
      lastLoginAt: null,
      createdAt: nowIso,
    });

    const renter: LocalRenter = {
      id: nextId(state, 'renters'),
      pgId,
      buildingId: r.building === 'Building A' ? buildingAId : buildingBId,
      userId: uidNum,
      name: r.name,
      phone: r.phone,
      email: r.email,
      roomNumber: r.room,
      dietPreference: r.dietPreference,
      status: 'approved',
      archivedAt: null,
      createdAt: nowIso,
    };
    state.renters.push(renter);
    insertedRenters.push(renter);
  }

  state.renters.push({
    id: nextId(state, 'renters'),
    pgId,
    buildingId: buildingBId,
    userId: null,
    name: 'Nikhil Gowda',
    phone: '+91 99001 10099',
    email: 'nikhil.gowda@example.in',
    roomNumber: 'B-301',
    dietPreference: 'veg',
    status: 'pending',
    archivedAt: null,
    createdAt: nowIso,
  });

  for (const slot of SEED_MENU) {
    for (const dishName of slot.dishes) {
      state.menuItems.push({
        id: nextId(state, 'menuItems'),
        pgId,
        dayOfWeek: slot.dayOfWeek,
        mealType: slot.mealType,
        dishName,
        archivedAt: null,
        createdAt: nowIso,
      });
    }
  }

  for (const notice of SEED_NOTICES) {
    state.kitchenNotices.push({
      id: nextId(state, 'kitchenNotices'),
      pgId,
      title: notice.title,
      message: notice.message,
      category: notice.category,
      pinned: notice.pinned,
      archivedAt: null,
      createdAt: nowIso,
    });
  }

  const todayIST = getISTParts().dateStr;
  const yesterdayIST = addDaysToDateStr(todayIST, -1);
  const tomorrowIST = addDaysToDateStr(todayIST, 1);
  const currentYM = todayIST.slice(0, 7);

  if (insertedRenters.length >= 10) {
    state.monthlyOptOuts.push(
      {
        id: nextId(state, 'monthlyOptOuts'),
        renterId: insertedRenters[1].id,
        yearMonth: currentYM,
        mealType: 'breakfast',
        repeatNextMonth: true,
        updatedAt: nowIso,
      },
      {
        id: nextId(state, 'monthlyOptOuts'),
        renterId: insertedRenters[4].id,
        yearMonth: currentYM,
        mealType: 'lunch',
        repeatNextMonth: false,
        updatedAt: nowIso,
      },
    );

    state.awayDates.push({
      id: nextId(state, 'awayDates'),
      renterId: insertedRenters[7].id,
      startDate: todayIST,
      endDate: addDaysToDateStr(todayIST, 2),
      createdAt: nowIso,
    });

    state.mealOverrides.push(
      {
        id: nextId(state, 'mealOverrides'),
        renterId: insertedRenters[2].id,
        mealDate: tomorrowIST,
        mealType: 'dinner',
        optedIn: false,
        updatedAt: nowIso,
      },
      {
        id: nextId(state, 'mealOverrides'),
        renterId: insertedRenters[1].id,
        mealDate: tomorrowIST,
        mealType: 'breakfast',
        optedIn: true,
        updatedAt: nowIso,
      },
    );

    state.mealFeedback.push(
      {
        id: nextId(state, 'mealFeedback'),
        pgId,
        renterId: insertedRenters[0].id,
        mealDate: yesterdayIST,
        mealType: 'lunch',
        rating: 5,
        tags: 'Fresh & Hot,Great Taste',
        comment: 'Rajma masala and chapatis were super fresh!',
        createdAt: nowIso,
      },
      {
        id: nextId(state, 'mealFeedback'),
        pgId,
        renterId: insertedRenters[3].id,
        mealDate: yesterdayIST,
        mealType: 'dinner',
        rating: 4,
        tags: 'Balanced Spice',
        comment: 'Bhindi was tasty, slightly more curd would be great.',
        createdAt: nowIso,
      },
    );
  }

  state.auditLogs.push({
    id: nextId(state, 'auditLogs'),
    actorUserId: 1,
    actorEmail: DEMO_ADMIN_EMAIL,
    action: 'pg.seeded',
    targetType: 'pg',
    targetId: pgId,
    summary: 'Initialized Saffron Residency PG (Bengaluru) with 2 buildings and 10 renters.',
    createdAt: nowIso,
  });

  return state;
}

function loadState(): LocalDbState {
  if (memoryState) return memoryState;
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as LocalDbState;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.pgs)) {
        memoryState = parsed;
        return parsed;
      }
    }
  } catch {
    // Re-seed if local file unreadable
  }
  const seeded = buildInitialSeedState();
  persistState(seeded);
  return seeded;
}

function linkRenterByEmailLocal(state: LocalDbState, userId: number, email: string) {
  const lower = email.toLowerCase();
  for (const r of state.renters) {
    if (r.email.toLowerCase() === lower && r.userId === null) {
      r.userId = userId;
    }
  }
}

export const localStore = {
  recordAuditLog(input: {
    actorUserId?: number | null;
    actorEmail: string;
    action: string;
    targetType: string;
    targetId?: number | null;
    summary: string;
  }) {
    const state = loadState();
    const row: LocalAuditLog = {
      id: nextId(state, 'auditLogs'),
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      summary: input.summary,
      createdAt: new Date().toISOString(),
    };
    state.auditLogs.push(row);
    persistState(state);
    return row;
  },

  syncAuthenticatedUser(uid: string, emailRaw: string, displayName?: string) {
    const state = loadState();
    const email = emailRaw.trim().toLowerCase();
    const fallbackName = displayName?.trim() || email.split('@')[0] || 'User';
    const nowIso = new Date().toISOString();

    const byUid = state.users.find((u) => u.uid === uid);
    if (byUid) {
      if (email === INITIAL_ADMIN_EMAIL && byUid.role !== 'admin') {
        byUid.role = 'admin';
        byUid.email = email;
      }
      byUid.lastLoginAt = nowIso;
      linkRenterByEmailLocal(state, byUid.id, byUid.email);
      persistState(state);
      return byUid;
    }

    const byEmail = state.users.find((u) => u.email.toLowerCase() === email);
    if (byEmail) {
      byEmail.uid = uid;
      if (email === INITIAL_ADMIN_EMAIL) byEmail.role = 'admin';
      byEmail.lastLoginAt = nowIso;
      linkRenterByEmailLocal(state, byEmail.id, byEmail.email);
      persistState(state);
      return byEmail;
    }

    const created: LocalUser = {
      id: nextId(state, 'users'),
      uid,
      email,
      name: fallbackName,
      phone: '',
      role: email === INITIAL_ADMIN_EMAIL ? 'admin' : 'renter',
      passwordHash: null,
      lastLoginAt: nowIso,
      createdAt: nowIso,
    };
    state.users.push(created);
    linkRenterByEmailLocal(state, created.id, created.email);
    persistState(state);
    return created;
  },

  authenticateWithPassword(emailRaw: string, password: string, portal: LoginPortal) {
    const state = loadState();
    const email = emailRaw.trim().toLowerCase();
    const user = state.users.find((u) => u.email.toLowerCase() === email);

    if (!user || !verifyPassword(password, user.passwordHash)) {
      const err = new Error('Invalid email or password.');
      (err as Error & { statusCode?: number }).statusCode = 401;
      throw err;
    }

    if (portal === 'admin' && user.role !== 'admin') {
      const err = new Error(
        `This account (${user.role}) does not have Admin access. Please sign in through the User Login panel.`,
      );
      (err as Error & { statusCode?: number }).statusCode = 403;
      throw err;
    }

    user.lastLoginAt = new Date().toISOString();
    linkRenterByEmailLocal(state, user.id, user.email);
    persistState(state);
    return user;
  },

  registerUserAccount(input: {
    name: string;
    email: string;
    phone: string;
    password: string;
    inviteToken?: string;
    buildingId?: number;
    roomNumber?: string;
    dietPreference?: DietPreference;
  }) {
    const state = loadState();
    const email = input.email.trim().toLowerCase();
    const existing = state.users.find((u) => u.email.toLowerCase() === email);
    if (existing) {
      const err = new Error('An account with this email already exists. Please sign in instead.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const nowIso = new Date().toISOString();
    const user: LocalUser = {
      id: nextId(state, 'users'),
      uid: `local-${crypto.randomUUID()}`,
      email,
      name: input.name.trim(),
      phone: input.phone.trim(),
      role: 'renter',
      passwordHash: hashPassword(input.password),
      lastLoginAt: nowIso,
      createdAt: nowIso,
    };
    state.users.push(user);

    let invitePgName: string | null = null;
    if (input.inviteToken && input.buildingId && input.roomNumber) {
      const pg = state.pgs.find((p) => p.inviteToken === input.inviteToken && !p.archivedAt);
      if (!pg) {
        const err = new Error('This PG invite code is invalid or archived.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      const b = state.buildings.find(
        (bld) => bld.id === input.buildingId && bld.pgId === pg.id && !bld.archivedAt,
      );
      if (!b) {
        const err = new Error('Selected building is not valid for this PG.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      const dupRenter = state.renters.find(
        (r) => r.pgId === pg.id && r.email.toLowerCase() === email,
      );
      if (!dupRenter) {
        state.renters.push({
          id: nextId(state, 'renters'),
          pgId: pg.id,
          buildingId: b.id,
          userId: user.id,
          name: input.name.trim(),
          phone: input.phone.trim(),
          email,
          roomNumber: input.roomNumber.trim(),
          dietPreference: normalizeDietPreference(input.dietPreference),
          status: 'pending',
          archivedAt: null,
          createdAt: nowIso,
        });
      }
      invitePgName = pg.name;
    } else {
      linkRenterByEmailLocal(state, user.id, email);
    }

    persistState(state);
    return { user, invitePgName };
  },

  setUserPassword(userId: number, currentPassword: string | undefined, newPassword: string) {
    const state = loadState();
    const user = state.users.find((u) => u.id === userId);
    if (!user) {
      const err = new Error('User not found.');
      (err as Error & { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (user.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
        const err = new Error('Current password is incorrect.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
    }
    user.passwordHash = hashPassword(newPassword);
    persistState(state);
    return { updated: true };
  },

  getUserWorkspaceContext(
    userId: number,
    userRole: string,
    previewRole?: string | null,
    previewPgId?: number | null,
    previewRenterId?: number | null,
  ) {
    const state = loadState();
    let effectiveRole: 'admin' | 'owner' | 'renter' =
      userRole === 'admin' || userRole === 'owner' || userRole === 'renter' ? userRole : 'renter';

    if (
      userRole === 'admin' &&
      (previewRole === 'owner' || previewRole === 'renter' || previewRole === 'admin')
    ) {
      effectiveRole = previewRole;
    }

    const sortedPgs = [...state.pgs].sort((a, b) => a.id - b.id);
    const sortedRenters = [...state.renters].sort((a, b) => a.id - b.id);

    let ownerPg = sortedPgs.find((p) => p.ownerUserId === userId && !p.archivedAt) ?? null;
    if (userRole === 'admin' && effectiveRole === 'owner') {
      ownerPg =
        (previewPgId ? sortedPgs.find((p) => p.id === previewPgId) : null) ??
        sortedPgs.find((p) => !p.archivedAt) ??
        sortedPgs[0] ??
        null;
    }

    let renterProfile = sortedRenters.find((r) => r.userId === userId && !r.archivedAt) ?? null;
    if (userRole === 'admin' && effectiveRole === 'renter') {
      renterProfile =
        (previewRenterId ? sortedRenters.find((r) => r.id === previewRenterId) : null) ??
        sortedRenters.find((r) => r.status === 'approved' && !r.archivedAt) ??
        null;
    }

    return {
      effectiveRole,
      ownerPgId: ownerPg?.id ?? null,
      renterId: renterProfile?.id ?? null,
      renterPgId: renterProfile?.pgId ?? null,
      renterStatus: renterProfile?.status ?? null,
      previewOptions:
        userRole === 'admin'
          ? {
              pgs: sortedPgs.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name })),
              renters: sortedRenters
                .filter((r) => r.status === 'approved' && !r.archivedAt)
                .slice(0, 15)
                .map((r) => ({ id: r.id, name: r.name, roomNumber: r.roomNumber })),
            }
          : null,
    };
  },

  listAdminOverview() {
    const state = loadState();
    const todayIST = getISTParts().dateStr;
    const userById = new Map(state.users.map((u) => [u.id, u]));

    let totalActiveBuildings = 0;
    let totalActiveRenters = 0;
    let totalPendingApprovals = 0;
    let totalMealsToday = 0;

    const pgs = [...state.pgs]
      .sort((a, b) => a.id - b.id)
      .map((pg) => {
        const owner = pg.ownerUserId ? userById.get(pg.ownerUserId) : null;
        const activeBuildings = state.buildings.filter(
          (b) => b.pgId === pg.id && !b.archivedAt,
        ).length;
        const activeRenters = state.renters.filter(
          (r) => r.pgId === pg.id && r.status === 'approved' && !r.archivedAt,
        ).length;
        const pendingRenters = state.renters.filter(
          (r) => r.pgId === pg.id && r.status === 'pending' && !r.archivedAt,
        ).length;

        const counts = this.getPgCountsForDate(pg.id, todayIST);
        if (!pg.archivedAt) {
          totalActiveBuildings += activeBuildings;
          totalActiveRenters += activeRenters;
          totalPendingApprovals += pendingRenters;
          totalMealsToday +=
            counts.meals.breakfast.total + counts.meals.lunch.total + counts.meals.dinner.total;
        }

        return {
          ...pg,
          owner: owner
            ? { id: owner.id, name: owner.name, email: owner.email, phone: owner.phone }
            : null,
          activeBuildings,
          activeRenters,
          pendingRenters,
          todayMeals: {
            breakfast: counts.meals.breakfast.total,
            lunch: counts.meals.lunch.total,
            dinner: counts.meals.dinner.total,
            away: counts.awayCount,
          },
        };
      });

    const recentLogs = [...state.auditLogs]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);

    return {
      pgs,
      auditLogs: recentLogs,
      summary: {
        totalActivePgs: pgs.filter((p) => !p.archivedAt).length,
        totalArchivedPgs: pgs.filter((p) => !!p.archivedAt).length,
        totalActiveBuildings,
        totalActiveRenters,
        totalPendingApprovals,
        totalMealsToday,
      },
      istNow: getISTParts(),
    };
  },

  createPgWithOwner(
    input: {
      name: string;
      city: string;
      ownerName: string;
      ownerEmail: string;
      ownerPhone: string;
      ownerPassword?: string;
    },
    actor?: { userId: number; email: string },
  ) {
    const state = loadState();
    const nowIso = new Date().toISOString();
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    let ownerRow = state.users.find((u) => u.email.toLowerCase() === ownerEmail);

    if (!ownerRow) {
      ownerRow = {
        id: nextId(state, 'users'),
        uid: `pending-owner-${crypto.randomUUID()}`,
        email: ownerEmail,
        name: input.ownerName.trim(),
        phone: input.ownerPhone.trim(),
        role: 'owner',
        passwordHash: input.ownerPassword?.trim() ? hashPassword(input.ownerPassword.trim()) : null,
        lastLoginAt: null,
        createdAt: nowIso,
      };
      state.users.push(ownerRow);
    } else {
      ownerRow.name = input.ownerName.trim();
      ownerRow.phone = input.ownerPhone.trim();
      ownerRow.role = ownerRow.role === 'admin' ? 'admin' : 'owner';
      if (input.ownerPassword?.trim()) {
        ownerRow.passwordHash = hashPassword(input.ownerPassword.trim());
      }
    }

    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 24);
    const inviteToken = `${slug || 'pg'}-${crypto.randomBytes(4).toString('hex')}`;

    const createdPg: LocalPg = {
      id: nextId(state, 'pgs'),
      name: input.name.trim(),
      city: input.city.trim() || 'Bengaluru',
      ownerUserId: ownerRow.id,
      inviteToken,
      breakfastCutoffTime: '21:00',
      breakfastCutoffPrevDay: true,
      lunchCutoffTime: '08:00',
      dinnerCutoffTime: '14:00',
      archivedAt: null,
      createdAt: nowIso,
    };
    state.pgs.push(createdPg);

    state.buildings.push({
      id: nextId(state, 'buildings'),
      pgId: createdPg.id,
      name: 'Building A',
      archivedAt: null,
      createdAt: nowIso,
    });

    if (actor) {
      state.auditLogs.push({
        id: nextId(state, 'auditLogs'),
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: 'pg.created',
        targetType: 'pg',
        targetId: createdPg.id,
        summary: `Created PG "${createdPg.name}" (${createdPg.city}) with owner ${ownerRow.email}.`,
        createdAt: nowIso,
      });
    }

    persistState(state);
    return { pg: createdPg, owner: ownerRow };
  },

  updatePgByAdmin(
    pgId: number,
    input: {
      name?: string;
      city?: string;
      ownerName?: string;
      ownerEmail?: string;
      ownerPhone?: string;
      ownerPassword?: string;
      archived?: boolean;
    },
    actor?: { userId: number; email: string },
  ) {
    const state = loadState();
    const pg = state.pgs.find((p) => p.id === pgId);
    if (!pg) return null;
    const nowIso = new Date().toISOString();

    if (input.ownerEmail && input.ownerEmail.trim()) {
      const normalizedEmail = input.ownerEmail.trim().toLowerCase();
      let ownerRow = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!ownerRow) {
        ownerRow = {
          id: nextId(state, 'users'),
          uid: `pending-owner-${crypto.randomUUID()}`,
          email: normalizedEmail,
          name: input.ownerName?.trim() || normalizedEmail.split('@')[0],
          phone: input.ownerPhone?.trim() || '',
          role: 'owner',
          passwordHash: input.ownerPassword?.trim() ? hashPassword(input.ownerPassword.trim()) : null,
          lastLoginAt: null,
          createdAt: nowIso,
        };
        state.users.push(ownerRow);
      } else {
        ownerRow.name = input.ownerName?.trim() || ownerRow.name;
        ownerRow.phone = input.ownerPhone?.trim() ?? ownerRow.phone;
        ownerRow.role = ownerRow.role === 'admin' ? 'admin' : 'owner';
        if (input.ownerPassword?.trim()) {
          ownerRow.passwordHash = hashPassword(input.ownerPassword.trim());
        }
      }
      pg.ownerUserId = ownerRow.id;
    }

    if (input.name !== undefined) pg.name = input.name.trim();
    if (input.city !== undefined) pg.city = input.city.trim();
    if (input.archived !== undefined) pg.archivedAt = input.archived ? nowIso : null;

    if (actor) {
      state.auditLogs.push({
        id: nextId(state, 'auditLogs'),
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: input.archived !== undefined ? (input.archived ? 'pg.archived' : 'pg.restored') : 'pg.updated',
        targetType: 'pg',
        targetId: pg.id,
        summary: `Updated PG "${pg.name}".`,
        createdAt: nowIso,
      });
    }

    persistState(state);
    return pg;
  },

  getPgById(pgId: number) {
    const state = loadState();
    return state.pgs.find((p) => p.id === pgId) ?? null;
  },

  getPgCountsForDate(pgId: number, targetDate: string) {
    const state = loadState();
    const pgBuildings = state.buildings.filter((b) => b.pgId === pgId);
    const pgRenters = state.renters.filter((r) => r.pgId === pgId);
    const renterIds = new Set(pgRenters.map((r) => r.id));

    const targetYM = targetDate.slice(0, 7);
    const prevYM = getPreviousYearMonth(targetYM);

    const awayByRenter = new Map<number, Array<{ startDate: string; endDate: string }>>();
    const overridesByRenter = new Map<
      number,
      Array<{ mealDate: string; mealType: MealType; optedIn: boolean }>
    >();
    const monthlyByRenter = new Map<
      number,
      Array<{ yearMonth: string; mealType: MealType; repeatNextMonth: boolean }>
    >();

    for (const a of state.awayDates) {
      if (!renterIds.has(a.renterId)) continue;
      const list = awayByRenter.get(a.renterId) ?? [];
      list.push({ startDate: a.startDate, endDate: a.endDate });
      awayByRenter.set(a.renterId, list);
    }

    for (const o of state.mealOverrides) {
      if (!renterIds.has(o.renterId) || o.mealDate !== targetDate) continue;
      const list = overridesByRenter.get(o.renterId) ?? [];
      list.push({ mealDate: o.mealDate, mealType: o.mealType, optedIn: o.optedIn });
      overridesByRenter.set(o.renterId, list);
    }

    for (const m of state.monthlyOptOuts) {
      if (!renterIds.has(m.renterId) || (m.yearMonth !== targetYM && m.yearMonth !== prevYM)) {
        continue;
      }
      const list = monthlyByRenter.get(m.renterId) ?? [];
      list.push({
        yearMonth: m.yearMonth,
        mealType: m.mealType,
        repeatNextMonth: m.repeatNextMonth,
      });
      monthlyByRenter.set(m.renterId, list);
    }

    return computePgMealCounts({
      targetDate,
      buildings: pgBuildings,
      renters: pgRenters,
      awayByRenter,
      overridesByRenter,
      monthlyByRenter,
    });
  },

  getPg7DayForecast(pgId: number, startDate: string) {
    const state = loadState();
    const pgBuildings = state.buildings.filter((b) => b.pgId === pgId);
    const pgRenters = state.renters.filter((r) => r.pgId === pgId);
    const renterIds = new Set(pgRenters.map((r) => r.id));

    const awayByRenter = new Map<number, Array<{ startDate: string; endDate: string }>>();
    for (const a of state.awayDates) {
      if (!renterIds.has(a.renterId)) continue;
      const list = awayByRenter.get(a.renterId) ?? [];
      list.push({ startDate: a.startDate, endDate: a.endDate });
      awayByRenter.set(a.renterId, list);
    }

    const monthlyByRenter = new Map<
      number,
      Array<{ yearMonth: string; mealType: MealType; repeatNextMonth: boolean }>
    >();
    for (const m of state.monthlyOptOuts) {
      if (!renterIds.has(m.renterId)) continue;
      const list = monthlyByRenter.get(m.renterId) ?? [];
      list.push({
        yearMonth: m.yearMonth,
        mealType: m.mealType,
        repeatNextMonth: m.repeatNextMonth,
      });
      monthlyByRenter.set(m.renterId, list);
    }

    const overridesByDateAndRenter = new Map<
      string,
      Map<number, Array<{ mealDate: string; mealType: MealType; optedIn: boolean }>>
    >();
    for (const o of state.mealOverrides) {
      if (!renterIds.has(o.renterId)) continue;
      let dateMap = overridesByDateAndRenter.get(o.mealDate);
      if (!dateMap) {
        dateMap = new Map();
        overridesByDateAndRenter.set(o.mealDate, dateMap);
      }
      const list = dateMap.get(o.renterId) ?? [];
      list.push({ mealDate: o.mealDate, mealType: o.mealType, optedIn: o.optedIn });
      dateMap.set(o.renterId, list);
    }

    return buildWeekForecastFromMaps({
      startDate,
      days: 7,
      buildings: pgBuildings,
      renters: pgRenters,
      awayByRenter,
      overridesByDateAndRenter,
      monthlyByRenter,
    });
  },

  listBuildingsForPg(pgId: number) {
    const state = loadState();
    return state.buildings
      .filter((b) => b.pgId === pgId)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  createBuilding(pgId: number, name: string) {
    const state = loadState();
    const row: LocalBuilding = {
      id: nextId(state, 'buildings'),
      pgId,
      name: name.trim(),
      archivedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.buildings.push(row);
    persistState(state);
    return row;
  },

  updateBuilding(pgId: number, buildingId: number, input: { name?: string; archived?: boolean }) {
    const state = loadState();
    const row = state.buildings.find((b) => b.id === buildingId && b.pgId === pgId);
    if (!row) return null;
    if (input.name !== undefined) row.name = input.name.trim();
    if (input.archived !== undefined) row.archivedAt = input.archived ? new Date().toISOString() : null;
    persistState(state);
    return row;
  },

  listRentersForPg(pgId: number) {
    const state = loadState();
    const bMap = new Map(state.buildings.map((b) => [b.id, b.name]));
    return state.renters
      .filter((r) => r.pgId === pgId)
      .map((r) => ({
        id: r.id,
        pgId: r.pgId,
        buildingId: r.buildingId,
        buildingName: bMap.get(r.buildingId) ?? 'Building',
        name: r.name,
        phone: r.phone,
        email: r.email,
        roomNumber: r.roomNumber,
        dietPreference: normalizeDietPreference(r.dietPreference),
        status: r.status,
        archivedAt: r.archivedAt,
        createdAt: r.createdAt,
      }))
      .sort(
        (a, b) =>
          a.buildingName.localeCompare(b.buildingName) ||
          a.roomNumber.localeCompare(b.roomNumber) ||
          a.name.localeCompare(b.name),
      );
  },

  createRenterByOwner(
    pgId: number,
    input: {
      name: string;
      phone: string;
      email: string;
      buildingId: number;
      roomNumber: string;
      dietPreference?: DietPreference;
    },
  ) {
    const state = loadState();
    const building = state.buildings.find((b) => b.id === input.buildingId && b.pgId === pgId);
    if (!building) {
      throw new Error('Selected building does not belong to this PG.');
    }
    const email = input.email.trim().toLowerCase();
    const existingUser = state.users.find((u) => u.email.toLowerCase() === email);
    const created: LocalRenter = {
      id: nextId(state, 'renters'),
      pgId,
      buildingId: input.buildingId,
      userId: existingUser?.id ?? null,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email,
      roomNumber: input.roomNumber.trim(),
      dietPreference: normalizeDietPreference(input.dietPreference),
      status: 'approved',
      archivedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.renters.push(created);
    persistState(state);
    return created;
  },

  updateRenterByOwner(
    pgId: number,
    renterId: number,
    input: {
      name?: string;
      phone?: string;
      email?: string;
      buildingId?: number;
      roomNumber?: string;
      dietPreference?: DietPreference;
      status?: 'pending' | 'approved' | 'rejected';
      archived?: boolean;
    },
  ) {
    const state = loadState();
    if (input.buildingId !== undefined) {
      const building = state.buildings.find((b) => b.id === input.buildingId && b.pgId === pgId);
      if (!building) {
        throw new Error('Target building does not belong to this PG.');
      }
    }
    const renter = state.renters.find((r) => r.id === renterId && r.pgId === pgId);
    if (!renter) return null;

    if (input.name !== undefined) renter.name = input.name.trim();
    if (input.phone !== undefined) renter.phone = input.phone.trim();
    if (input.email !== undefined) renter.email = input.email.trim().toLowerCase();
    if (input.buildingId !== undefined) renter.buildingId = input.buildingId;
    if (input.roomNumber !== undefined) renter.roomNumber = input.roomNumber.trim();
    if (input.dietPreference !== undefined) {
      renter.dietPreference = normalizeDietPreference(input.dietPreference);
    }
    if (input.status !== undefined) renter.status = input.status;
    if (input.archived !== undefined) {
      renter.archivedAt = input.archived ? new Date().toISOString() : null;
    }
    persistState(state);
    return renter;
  },

  listMenuForPg(pgId: number) {
    const state = loadState();
    return state.menuItems
      .filter((m) => m.pgId === pgId && !m.archivedAt)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.id - b.id);
  },

  addMenuItem(pgId: number, input: { dayOfWeek: number; mealType: MealType; dishName: string }) {
    const state = loadState();
    const row: LocalMenuItem = {
      id: nextId(state, 'menuItems'),
      pgId,
      dayOfWeek: input.dayOfWeek,
      mealType: input.mealType,
      dishName: input.dishName.trim(),
      archivedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.menuItems.push(row);
    persistState(state);
    return row;
  },

  updateMenuItem(pgId: number, itemId: number, input: { dishName?: string; archived?: boolean }) {
    const state = loadState();
    const row = state.menuItems.find((m) => m.id === itemId && m.pgId === pgId);
    if (!row) return null;
    if (input.dishName !== undefined) row.dishName = input.dishName.trim();
    if (input.archived !== undefined) row.archivedAt = input.archived ? new Date().toISOString() : null;
    persistState(state);
    return row;
  },

  updatePgCutoffs(pgId: number, cutoffs: CutoffConfig) {
    const state = loadState();
    const pg = state.pgs.find((p) => p.id === pgId);
    if (!pg) return null;
    pg.breakfastCutoffTime = cutoffs.breakfastCutoffTime;
    pg.breakfastCutoffPrevDay = cutoffs.breakfastCutoffPrevDay;
    pg.lunchCutoffTime = cutoffs.lunchCutoffTime;
    pg.dinnerCutoffTime = cutoffs.dinnerCutoffTime;
    persistState(state);
    return pg;
  },

  listNoticesForPg(pgId: number) {
    const state = loadState();
    return state.kitchenNotices
      .filter((n) => n.pgId === pgId && !n.archivedAt)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.id - a.id);
  },

  createKitchenNotice(
    pgId: number,
    input: { title: string; message: string; category: NoticeCategory; pinned?: boolean },
  ) {
    const state = loadState();
    const row: LocalKitchenNotice = {
      id: nextId(state, 'kitchenNotices'),
      pgId,
      title: input.title.trim(),
      message: input.message.trim(),
      category: input.category,
      pinned: Boolean(input.pinned),
      archivedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.kitchenNotices.push(row);
    persistState(state);
    return row;
  },

  updateKitchenNotice(
    pgId: number,
    noticeId: number,
    input: { pinned?: boolean; archived?: boolean },
  ) {
    const state = loadState();
    const row = state.kitchenNotices.find((n) => n.id === noticeId && n.pgId === pgId);
    if (!row) return null;
    if (input.pinned !== undefined) row.pinned = input.pinned;
    if (input.archived !== undefined) row.archivedAt = input.archived ? new Date().toISOString() : null;
    persistState(state);
    return row;
  },

  getOwnerFeedbackSummary(pgId: number) {
    const state = loadState();
    const rows = state.mealFeedback.filter((f) => f.pgId === pgId);
    return aggregateFeedbackSummary(rows);
  },

  getInviteDetails(inviteToken: string) {
    const state = loadState();
    const pg = state.pgs.find((p) => p.inviteToken === inviteToken && !p.archivedAt);
    if (!pg) return null;
    const pgBuildings = state.buildings
      .filter((b) => b.pgId === pg.id && !b.archivedAt)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((b) => ({ id: b.id, name: b.name }));
    return {
      pgName: pg.name,
      city: pg.city,
      buildings: pgBuildings,
    };
  },

  registerRenterViaInvite(
    inviteToken: string,
    input: {
      name: string;
      phone: string;
      email: string;
      buildingId: number;
      roomNumber: string;
      password?: string;
      dietPreference?: DietPreference;
    },
  ) {
    const state = loadState();
    const pg = state.pgs.find((p) => p.inviteToken === inviteToken && !p.archivedAt);
    if (!pg) {
      throw new Error('This invite link is no longer active.');
    }
    const b = state.buildings.find(
      (bld) => bld.id === input.buildingId && bld.pgId === pg.id && !bld.archivedAt,
    );
    if (!b) {
      throw new Error('Selected building is not valid for this PG.');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const existingRenter = state.renters.find(
      (r) => r.pgId === pg.id && r.email.toLowerCase() === normalizedEmail,
    );
    if (existingRenter) {
      throw new Error('A registration with this email already exists for this PG.');
    }

    const nowIso = new Date().toISOString();
    let user = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user && input.password?.trim()) {
      user = {
        id: nextId(state, 'users'),
        uid: `local-${crypto.randomUUID()}`,
        email: normalizedEmail,
        name: input.name.trim(),
        phone: input.phone.trim(),
        role: 'renter',
        passwordHash: hashPassword(input.password.trim()),
        lastLoginAt: null,
        createdAt: nowIso,
      };
      state.users.push(user);
    }

    const created: LocalRenter = {
      id: nextId(state, 'renters'),
      pgId: pg.id,
      buildingId: input.buildingId,
      userId: user?.id ?? null,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: normalizedEmail,
      roomNumber: input.roomNumber.trim(),
      dietPreference: normalizeDietPreference(input.dietPreference),
      status: 'pending',
      archivedAt: null,
      createdAt: nowIso,
    };
    state.renters.push(created);
    persistState(state);
    return { id: created.id, name: created.name, status: created.status };
  },

  getRenterDashboard(renterId: number, targetDate: string) {
    const state = loadState();
    const renter = state.renters.find((r) => r.id === renterId);
    if (!renter) return null;
    const building = state.buildings.find((b) => b.id === renter.buildingId);
    const pg = state.pgs.find((p) => p.id === renter.pgId);
    if (!pg) return null;

    const cutoffs: CutoffConfig = {
      breakfastCutoffTime: pg.breakfastCutoffTime,
      breakfastCutoffPrevDay: pg.breakfastCutoffPrevDay,
      lunchCutoffTime: pg.lunchCutoffTime,
      dinnerCutoffTime: pg.dinnerCutoffTime,
    };

    const dayOfWeek = getDayOfWeekFromDateStr(targetDate);
    const weeklyMenu = state.menuItems
      .filter((m) => m.pgId === pg.id && !m.archivedAt)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.id - b.id);
    const menuRows = weeklyMenu.filter((m) => m.dayOfWeek === dayOfWeek);
    const awayRows = state.awayDates
      .filter((a) => a.renterId === renter.id)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const overrideRows = state.mealOverrides.filter(
      (o) => o.renterId === renter.id && o.mealDate === targetDate,
    );
    const allOverrides = state.mealOverrides.filter((o) => o.renterId === renter.id);
    const monthlyRows = state.monthlyOptOuts
      .filter((m) => m.renterId === renter.id)
      .sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));
    const feedbackRows = state.mealFeedback.filter(
      (f) => f.renterId === renter.id && f.mealDate === targetDate,
    );

    const now = new Date();
    const istNow = getISTParts(now);

    const meals = MEAL_TYPES.map((mealType) => {
      const resolved = resolveMealStatus({
        mealDate: targetDate,
        mealType,
        awayDates: awayRows,
        overrides: overrideRows,
        monthlyOptOuts: monthlyRows,
      });
      const locked = isMealLocked(targetDate, mealType, cutoffs, now);
      const dishes = menuRows.filter((m) => m.mealType === mealType).map((m) => m.dishName);
      const fb = feedbackRows.find((f) => f.mealType === mealType);

      return {
        mealType,
        optedIn: resolved.optedIn,
        reason: resolved.reason,
        locked,
        dishes,
        myFeedback: fb
          ? {
              rating: fb.rating,
              tags: fb.tags
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              comment: fb.comment,
            }
          : null,
      };
    });

    const impactStats = computeMonthlyOptOutImpact({
      yearMonth: targetDate.slice(0, 7),
      upToDate: istNow.dateStr,
      awayDates: awayRows,
      overrides: allOverrides,
      monthlyOptOuts: monthlyRows,
    });

    return {
      renter: {
        id: renter.id,
        pgId: renter.pgId,
        buildingId: renter.buildingId,
        buildingName: building?.name ?? 'Building',
        name: renter.name,
        phone: renter.phone,
        email: renter.email,
        roomNumber: renter.roomNumber,
        dietPreference: normalizeDietPreference(renter.dietPreference),
        status: renter.status,
        archivedAt: renter.archivedAt,
      },
      pg: {
        id: pg.id,
        name: pg.name,
        city: pg.city,
        cutoffs,
      },
      date: targetDate,
      serverNowIst: istNow,
      meals,
      weeklyMenu,
      notices: this.listNoticesForPg(pg.id),
      monthlyOptOuts: monthlyRows,
      awayDates: awayRows,
      impactStats,
    };
  },

  updateRenterSelfProfile(
    renterId: number,
    input: { dietPreference?: DietPreference; phone?: string },
  ) {
    const state = loadState();
    const renter = state.renters.find((r) => r.id === renterId);
    if (!renter) return null;
    if (input.dietPreference !== undefined) {
      renter.dietPreference = normalizeDietPreference(input.dietPreference);
    }
    if (input.phone !== undefined && input.phone.trim()) {
      renter.phone = input.phone.trim();
    }
    persistState(state);
    return renter;
  },

  setRenterMealOverride(
    renterId: number,
    mealDate: string,
    mealType: MealType,
    optedIn: boolean,
  ) {
    const state = loadState();
    const renter = state.renters.find((r) => r.id === renterId);
    if (!renter || renter.archivedAt || renter.status !== 'approved') {
      throw new Error('Only active approved renters can update meal preferences.');
    }
    const pg = state.pgs.find((p) => p.id === renter.pgId);
    if (!pg) throw new Error('PG not found.');

    const cutoffs: CutoffConfig = {
      breakfastCutoffTime: pg.breakfastCutoffTime,
      breakfastCutoffPrevDay: pg.breakfastCutoffPrevDay,
      lunchCutoffTime: pg.lunchCutoffTime,
      dinnerCutoffTime: pg.dinnerCutoffTime,
    };

    if (isMealLocked(mealDate, mealType, cutoffs, new Date())) {
      const err = new Error(`Cut-off passed for ${mealType} on ${mealDate} (IST). Changes are locked.`);
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const isAway = state.awayDates.some(
      (a) => a.renterId === renterId && mealDate >= a.startDate && mealDate <= a.endDate,
    );
    if (isAway) {
      const err = new Error('This date is inside your away range. Remove or adjust away dates first.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const nowIso = new Date().toISOString();
    let row = state.mealOverrides.find(
      (o) => o.renterId === renterId && o.mealDate === mealDate && o.mealType === mealType,
    );
    if (row) {
      row.optedIn = optedIn;
      row.updatedAt = nowIso;
    } else {
      row = {
        id: nextId(state, 'mealOverrides'),
        renterId,
        mealDate,
        mealType,
        optedIn,
        updatedAt: nowIso,
      };
      state.mealOverrides.push(row);
    }
    persistState(state);
    return row;
  },

  setRenterMonthlyOptOut(
    renterId: number,
    yearMonth: string,
    mealType: MealType,
    optedOut: boolean,
    repeatNextMonth: boolean,
  ) {
    const state = loadState();
    if (!optedOut) {
      state.monthlyOptOuts = state.monthlyOptOuts.filter(
        (m) => !(m.renterId === renterId && m.yearMonth === yearMonth && m.mealType === mealType),
      );
      persistState(state);
      return { removed: true };
    }

    const nowIso = new Date().toISOString();
    let row = state.monthlyOptOuts.find(
      (m) => m.renterId === renterId && m.yearMonth === yearMonth && m.mealType === mealType,
    );
    if (row) {
      row.repeatNextMonth = repeatNextMonth;
      row.updatedAt = nowIso;
    } else {
      row = {
        id: nextId(state, 'monthlyOptOuts'),
        renterId,
        yearMonth,
        mealType,
        repeatNextMonth,
        updatedAt: nowIso,
      };
      state.monthlyOptOuts.push(row);
    }
    persistState(state);
    return row;
  },

  addRenterAwayDates(renterId: number, startDate: string, endDate: string) {
    const state = loadState();
    if (endDate < startDate) {
      const err = new Error('End date must be on or after start date.');
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const todayIST = getISTParts().dateStr;
    if (endDate < todayIST) {
      const err = new Error('Away dates cannot end in the past.');
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const row: LocalAwayDate = {
      id: nextId(state, 'awayDates'),
      renterId,
      startDate,
      endDate,
      createdAt: new Date().toISOString(),
    };
    state.awayDates.push(row);
    persistState(state);
    return row;
  },

  deleteRenterAwayDates(renterId: number, awayId: number) {
    const state = loadState();
    const existing = state.awayDates.find((a) => a.id === awayId && a.renterId === renterId);
    if (!existing) return null;
    const todayIST = getISTParts().dateStr;
    if (existing.endDate < todayIST) {
      const err = new Error('Past away dates cannot be removed so historical counts stay unchanged.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }
    state.awayDates = state.awayDates.filter((a) => !(a.id === awayId && a.renterId === renterId));
    persistState(state);
    return { deleted: true };
  },

  upsertRenterMealFeedback(
    renterId: number,
    input: { mealDate: string; mealType: MealType; rating: number; tags: string[]; comment: string },
  ) {
    const state = loadState();
    const renter = state.renters.find((r) => r.id === renterId);
    if (!renter || renter.archivedAt || renter.status !== 'approved') {
      throw new Error('Only active approved renters can rate meals.');
    }
    const tagsStr = input.tags.slice(0, 4).join(',');
    let row = state.mealFeedback.find(
      (f) => f.renterId === renterId && f.mealDate === input.mealDate && f.mealType === input.mealType,
    );
    if (row) {
      row.rating = input.rating;
      row.tags = tagsStr;
      row.comment = input.comment.trim();
    } else {
      row = {
        id: nextId(state, 'mealFeedback'),
        pgId: renter.pgId,
        renterId,
        mealDate: input.mealDate,
        mealType: input.mealType,
        rating: input.rating,
        tags: tagsStr,
        comment: input.comment.trim(),
        createdAt: new Date().toISOString(),
      };
      state.mealFeedback.push(row);
    }
    persistState(state);
    return {
      rating: row.rating,
      tags: input.tags.slice(0, 4),
      comment: row.comment,
    };
  },
};
