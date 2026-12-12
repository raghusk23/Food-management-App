import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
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
import { ensureSeedData } from './seed.ts';
import { INITIAL_ADMIN_EMAIL } from './seedData.ts';
import { localStore } from './localStore.ts';
import {
  aggregateFeedbackSummary,
  buildWeekForecastFromMaps,
  computeMonthlyOptOutImpact,
} from './aggregators.ts';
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
import type { LoginPortal, NoticeCategory } from '../types/app.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`[DB] ${context}:`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function recordAuditLog(input: {
  actorUserId?: number | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: number | null;
  summary: string;
}) {
  if (!hasPostgresConfig()) return localStore.recordAuditLog(input);
  try {
    await db.insert(auditLogs).values({
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      summary: input.summary,
    });
  } catch (err) {
    console.warn('[AuditLog] non-fatal insert failure:', err);
  }
}

export async function syncAuthenticatedUser(uid: string, emailRaw: string, displayName?: string) {
  if (!hasPostgresConfig()) return localStore.syncAuthenticatedUser(uid, emailRaw, displayName);
  try {
    await ensureSeedData();
    const email = emailRaw.trim().toLowerCase();
    const fallbackName = displayName?.trim() || email.split('@')[0] || 'User';

    const byUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (byUid.length > 0) {
      let current = byUid[0];
      const nextRole = email === INITIAL_ADMIN_EMAIL ? 'admin' : current.role;
      const [updated] = await db
        .update(users)
        .set({ role: nextRole, email, lastLoginAt: new Date() })
        .where(eq(users.id, current.id))
        .returning();
      current = updated;
      await linkRenterByEmail(current.id, current.email);
      return current;
    }

    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail.length > 0) {
      const existing = byEmail[0];
      const nextRole = email === INITIAL_ADMIN_EMAIL ? 'admin' : existing.role;
      const [updated] = await db
        .update(users)
        .set({ uid, role: nextRole, lastLoginAt: new Date() })
        .where(eq(users.id, existing.id))
        .returning();
      await linkRenterByEmail(updated.id, updated.email);
      return updated;
    }

    const initialRole = email === INITIAL_ADMIN_EMAIL ? 'admin' : 'renter';
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: fallbackName,
        phone: '',
        role: initialRole,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, lastLoginAt: new Date() },
      })
      .returning();

    await linkRenterByEmail(created.id, created.email);
    return created;
  } catch (error) {
    wrapDbError('syncAuthenticatedUser', error);
  }
}

export async function authenticateWithPassword(
  emailRaw: string,
  password: string,
  portal: LoginPortal,
) {
  if (!hasPostgresConfig()) return localStore.authenticateWithPassword(emailRaw, password, portal);
  try {
    await ensureSeedData();
    const email = emailRaw.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = rows[0];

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

    const [updated] = await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    await linkRenterByEmail(updated.id, updated.email);
    return updated;
  } catch (error) {
    if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode) {
      throw error;
    }
    wrapDbError('authenticateWithPassword', error);
  }
}

export async function registerUserAccount(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  inviteToken?: string;
  buildingId?: number;
  roomNumber?: string;
  dietPreference?: DietPreference;
}) {
  if (!hasPostgresConfig()) return localStore.registerUserAccount(input);
  try {
    await ensureSeedData();
    const email = input.email.trim().toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      const err = new Error('An account with this email already exists. Please sign in instead.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const [createdUser] = await db
      .insert(users)
      .values({
        uid: `local-${crypto.randomUUID()}`,
        email,
        name: input.name.trim(),
        phone: input.phone.trim(),
        role: 'renter',
        passwordHash: hashPassword(input.password),
        lastLoginAt: new Date(),
      })
      .returning();

    let invitePgName: string | null = null;
    if (input.inviteToken && input.buildingId && input.roomNumber) {
      const pgRows = await db
        .select()
        .from(pgs)
        .where(eq(pgs.inviteToken, input.inviteToken))
        .limit(1);
      const pg = pgRows[0];
      if (!pg || pg.archivedAt) {
        const err = new Error('This PG invite code is invalid or archived.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const bRows = await db
        .select()
        .from(buildings)
        .where(
          and(
            eq(buildings.id, input.buildingId),
            eq(buildings.pgId, pg.id),
            isNull(buildings.archivedAt),
          ),
        )
        .limit(1);
      if (bRows.length === 0) {
        const err = new Error('Selected building is not valid for this PG.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const dupRenter = await db
        .select({ id: renters.id })
        .from(renters)
        .where(and(eq(renters.pgId, pg.id), eq(renters.email, email)))
        .limit(1);

      if (dupRenter.length === 0) {
        await db.insert(renters).values({
          pgId: pg.id,
          buildingId: input.buildingId,
          userId: createdUser.id,
          name: input.name.trim(),
          phone: input.phone.trim(),
          email,
          roomNumber: input.roomNumber.trim(),
          dietPreference: normalizeDietPreference(input.dietPreference),
          status: 'pending',
        });
      }
      invitePgName = pg.name;
    } else {
      await linkRenterByEmail(createdUser.id, email);
    }

    return { user: createdUser, invitePgName };
  } catch (error) {
    if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode) {
      throw error;
    }
    wrapDbError('registerUserAccount', error);
  }
}

export async function setUserPassword(
  userId: number,
  currentPassword: string | undefined,
  newPassword: string,
) {
  if (!hasPostgresConfig()) return localStore.setUserPassword(userId, currentPassword, newPassword);
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];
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
    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, userId));
    return { updated: true };
  } catch (error) {
    if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode) {
      throw error;
    }
    wrapDbError('setUserPassword', error);
  }
}

async function linkRenterByEmail(userId: number, email: string) {
  await db
    .update(renters)
    .set({ userId })
    .where(and(eq(renters.email, email.toLowerCase()), isNull(renters.userId)));
}

export async function getUserWorkspaceContext(
  userId: number,
  userRole: string,
  previewRole?: string | null,
  previewPgId?: number | null,
  previewRenterId?: number | null,
) {
  if (!hasPostgresConfig()) {
    return localStore.getUserWorkspaceContext(
      userId,
      userRole,
      previewRole,
      previewPgId,
      previewRenterId,
    );
  }
  try {
    await ensureSeedData();

    let effectiveRole: 'admin' | 'owner' | 'renter' =
      userRole === 'admin' || userRole === 'owner' || userRole === 'renter' ? userRole : 'renter';

    if (
      userRole === 'admin' &&
      (previewRole === 'owner' || previewRole === 'renter' || previewRole === 'admin')
    ) {
      effectiveRole = previewRole;
    }

    const allPgs = await db.select().from(pgs).orderBy(asc(pgs.id));
    const allRenters = await db
      .select({
        id: renters.id,
        pgId: renters.pgId,
        buildingId: renters.buildingId,
        name: renters.name,
        roomNumber: renters.roomNumber,
        status: renters.status,
        archivedAt: renters.archivedAt,
        userId: renters.userId,
      })
      .from(renters)
      .orderBy(asc(renters.id));

    let ownerPg = allPgs.find((p) => p.ownerUserId === userId && !p.archivedAt) ?? null;
    if (userRole === 'admin' && effectiveRole === 'owner') {
      ownerPg =
        (previewPgId ? allPgs.find((p) => p.id === previewPgId) : null) ??
        allPgs.find((p) => !p.archivedAt) ??
        allPgs[0] ??
        null;
    }

    let renterProfile = allRenters.find((r) => r.userId === userId && !r.archivedAt) ?? null;
    if (userRole === 'admin' && effectiveRole === 'renter') {
      renterProfile =
        (previewRenterId ? allRenters.find((r) => r.id === previewRenterId) : null) ??
        allRenters.find((r) => r.status === 'approved' && !r.archivedAt) ??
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
              pgs: allPgs.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name })),
              renters: allRenters
                .filter((r) => r.status === 'approved' && !r.archivedAt)
                .slice(0, 15)
                .map((r) => ({ id: r.id, name: r.name, roomNumber: r.roomNumber })),
            }
          : null,
    };
  } catch (error) {
    wrapDbError('getUserWorkspaceContext', error);
  }
}

/* ==================== ADMIN QUERIES ==================== */

export async function listAdminOverview() {
  if (!hasPostgresConfig()) return localStore.listAdminOverview();
  try {
    await ensureSeedData();
    const todayIST = getISTParts().dateStr;
    const [pgRows, ownerRows, bRows, rRows, recentLogs] = await Promise.all([
      db.select().from(pgs).orderBy(asc(pgs.id)),
      db.select().from(users),
      db.select().from(buildings),
      db.select().from(renters),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
    ]);

    const userById = new Map(ownerRows.map((u) => [u.id, u]));
    let totalActiveBuildings = 0;
    let totalActiveRenters = 0;
    let totalPendingApprovals = 0;
    let totalMealsToday = 0;

    const pgsWithStats = await Promise.all(
      pgRows.map(async (pg) => {
        const owner = pg.ownerUserId ? userById.get(pg.ownerUserId) : null;
        const activeBuildings = bRows.filter((b) => b.pgId === pg.id && !b.archivedAt).length;
        const activeRenters = rRows.filter(
          (r) => r.pgId === pg.id && r.status === 'approved' && !r.archivedAt,
        ).length;
        const pendingRenters = rRows.filter(
          (r) => r.pgId === pg.id && r.status === 'pending' && !r.archivedAt,
        ).length;

        const counts = await getPgCountsForDate(pg.id, todayIST);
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
      }),
    );

    return {
      pgs: pgsWithStats,
      auditLogs: recentLogs,
      summary: {
        totalActivePgs: pgsWithStats.filter((p) => !p.archivedAt).length,
        totalArchivedPgs: pgsWithStats.filter((p) => !!p.archivedAt).length,
        totalActiveBuildings,
        totalActiveRenters,
        totalPendingApprovals,
        totalMealsToday,
      },
      istNow: getISTParts(),
    };
  } catch (error) {
    wrapDbError('listAdminOverview', error);
  }
}

export async function createPgWithOwner(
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
  if (!hasPostgresConfig()) return localStore.createPgWithOwner(input, actor);
  try {
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    let ownerRow = (await db.select().from(users).where(eq(users.email, ownerEmail)).limit(1))[0];
    const hashed = input.ownerPassword?.trim() ? hashPassword(input.ownerPassword.trim()) : undefined;

    if (!ownerRow) {
      const [insertedOwner] = await db
        .insert(users)
        .values({
          uid: `pending-owner-${crypto.randomUUID()}`,
          email: ownerEmail,
          name: input.ownerName.trim(),
          phone: input.ownerPhone.trim(),
          role: 'owner',
          passwordHash: hashed ?? null,
        })
        .returning();
      ownerRow = insertedOwner;
    } else {
      const nextRole = ownerRow.role === 'admin' ? 'admin' : 'owner';
      const [updatedOwner] = await db
        .update(users)
        .set({
          name: input.ownerName.trim(),
          phone: input.ownerPhone.trim(),
          role: nextRole,
          ...(hashed ? { passwordHash: hashed } : {}),
        })
        .where(eq(users.id, ownerRow.id))
        .returning();
      ownerRow = updatedOwner;
    }

    const slug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 24);
    const inviteToken = `${slug || 'pg'}-${crypto.randomBytes(4).toString('hex')}`;

    const [createdPg] = await db
      .insert(pgs)
      .values({
        name: input.name.trim(),
        city: input.city.trim() || 'Bengaluru',
        ownerUserId: ownerRow.id,
        inviteToken,
      })
      .returning();

    await db.insert(buildings).values({
      pgId: createdPg.id,
      name: 'Building A',
    });

    if (actor) {
      await recordAuditLog({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: 'pg.created',
        targetType: 'pg',
        targetId: createdPg.id,
        summary: `Created PG "${createdPg.name}" (${createdPg.city}) with owner ${ownerRow.email}.`,
      });
    }

    return { pg: createdPg, owner: ownerRow };
  } catch (error) {
    wrapDbError('createPgWithOwner', error);
  }
}

export async function updatePgByAdmin(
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
  if (!hasPostgresConfig()) return localStore.updatePgByAdmin(pgId, input, actor);
  try {
    const existing = (await db.select().from(pgs).where(eq(pgs.id, pgId)).limit(1))[0];
    if (!existing) return null;

    let ownerUserId = existing.ownerUserId;
    const hashed = input.ownerPassword?.trim() ? hashPassword(input.ownerPassword.trim()) : undefined;

    if (input.ownerEmail && input.ownerEmail.trim()) {
      const normalizedEmail = input.ownerEmail.trim().toLowerCase();
      let ownerRow = (await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1))[0];
      if (!ownerRow) {
        const [createdOwner] = await db
          .insert(users)
          .values({
            uid: `pending-owner-${crypto.randomUUID()}`,
            email: normalizedEmail,
            name: input.ownerName?.trim() || normalizedEmail.split('@')[0],
            phone: input.ownerPhone?.trim() || '',
            role: 'owner',
            passwordHash: hashed ?? null,
          })
          .returning();
        ownerRow = createdOwner;
      } else {
        const nextRole = ownerRow.role === 'admin' ? 'admin' : 'owner';
        const [updatedOwner] = await db
          .update(users)
          .set({
            name: input.ownerName?.trim() || ownerRow.name,
            phone: input.ownerPhone?.trim() ?? ownerRow.phone,
            role: nextRole,
            ...(hashed ? { passwordHash: hashed } : {}),
          })
          .where(eq(users.id, ownerRow.id))
          .returning();
        ownerRow = updatedOwner;
      }
      ownerUserId = ownerRow.id;
    }

    const updateSet: Record<string, unknown> = { ownerUserId };
    if (input.name !== undefined) updateSet.name = input.name.trim();
    if (input.city !== undefined) updateSet.city = input.city.trim();
    if (input.archived !== undefined) {
      updateSet.archivedAt = input.archived ? new Date() : null;
    }

    const [updated] = await db
      .update(pgs)
      .set(updateSet)
      .where(eq(pgs.id, pgId))
      .returning();

    if (actor && updated) {
      await recordAuditLog({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: input.archived !== undefined ? (input.archived ? 'pg.archived' : 'pg.restored') : 'pg.updated',
        targetType: 'pg',
        targetId: updated.id,
        summary: `Updated PG "${updated.name}".`,
      });
    }

    return updated;
  } catch (error) {
    wrapDbError('updatePgByAdmin', error);
  }
}

/* ==================== OWNER QUERIES (PRIVACY-ENFORCED) ==================== */

export async function getPgById(pgId: number) {
  if (!hasPostgresConfig()) return localStore.getPgById(pgId);
  try {
    const rows = await db.select().from(pgs).where(eq(pgs.id, pgId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getPgById', error);
  }
}

export async function getPgCountsForDate(pgId: number, targetDate: string) {
  if (!hasPostgresConfig()) return localStore.getPgCountsForDate(pgId, targetDate);
  try {
    const pgBuildings = await db
      .select({
        id: buildings.id,
        name: buildings.name,
        archivedAt: buildings.archivedAt,
      })
      .from(buildings)
      .where(eq(buildings.pgId, pgId));

    const pgRenters = await db
      .select({
        id: renters.id,
        buildingId: renters.buildingId,
        status: renters.status,
        archivedAt: renters.archivedAt,
        dietPreference: renters.dietPreference,
      })
      .from(renters)
      .where(eq(renters.pgId, pgId));

    const renterIds = pgRenters.map((r) => r.id);

    const awayByRenter = new Map<number, Array<{ startDate: string; endDate: string }>>();
    const overridesByRenter = new Map<
      number,
      Array<{ mealDate: string; mealType: MealType; optedIn: boolean }>
    >();
    const monthlyByRenter = new Map<
      number,
      Array<{ yearMonth: string; mealType: MealType; repeatNextMonth: boolean }>
    >();

    if (renterIds.length > 0) {
      const targetYM = targetDate.slice(0, 7);
      const prevYM = getPreviousYearMonth(targetYM);

      const [awayRows, overrideRows, monthlyRows] = await Promise.all([
        db
          .select({
            renterId: awayDates.renterId,
            startDate: awayDates.startDate,
            endDate: awayDates.endDate,
          })
          .from(awayDates)
          .where(inArray(awayDates.renterId, renterIds)),
        db
          .select({
            renterId: mealOverrides.renterId,
            mealDate: mealOverrides.mealDate,
            mealType: mealOverrides.mealType,
            optedIn: mealOverrides.optedIn,
          })
          .from(mealOverrides)
          .where(
            and(
              inArray(mealOverrides.renterId, renterIds),
              eq(mealOverrides.mealDate, targetDate),
            ),
          ),
        db
          .select({
            renterId: monthlyOptOuts.renterId,
            yearMonth: monthlyOptOuts.yearMonth,
            mealType: monthlyOptOuts.mealType,
            repeatNextMonth: monthlyOptOuts.repeatNextMonth,
          })
          .from(monthlyOptOuts)
          .where(
            and(
              inArray(monthlyOptOuts.renterId, renterIds),
              inArray(monthlyOptOuts.yearMonth, [targetYM, prevYM]),
            ),
          ),
      ]);

      for (const a of awayRows) {
        const list = awayByRenter.get(a.renterId) ?? [];
        list.push({ startDate: a.startDate, endDate: a.endDate });
        awayByRenter.set(a.renterId, list);
      }
      for (const o of overrideRows) {
        const list = overridesByRenter.get(o.renterId) ?? [];
        list.push({
          mealDate: o.mealDate,
          mealType: o.mealType as MealType,
          optedIn: o.optedIn,
        });
        overridesByRenter.set(o.renterId, list);
      }
      for (const m of monthlyRows) {
        const list = monthlyByRenter.get(m.renterId) ?? [];
        list.push({
          yearMonth: m.yearMonth,
          mealType: m.mealType as MealType,
          repeatNextMonth: m.repeatNextMonth,
        });
        monthlyByRenter.set(m.renterId, list);
      }
    }

    return computePgMealCounts({
      targetDate,
      buildings: pgBuildings,
      renters: pgRenters,
      awayByRenter,
      overridesByRenter,
      monthlyByRenter,
    });
  } catch (error) {
    wrapDbError('getPgCountsForDate', error);
  }
}

export async function getPg7DayForecast(pgId: number, startDate: string) {
  if (!hasPostgresConfig()) return localStore.getPg7DayForecast(pgId, startDate);
  try {
    const endDate = addDaysToDateStr(startDate, 6);
    const pgBuildings = await db
      .select({ id: buildings.id, name: buildings.name, archivedAt: buildings.archivedAt })
      .from(buildings)
      .where(eq(buildings.pgId, pgId));

    const pgRenters = await db
      .select({
        id: renters.id,
        buildingId: renters.buildingId,
        status: renters.status,
        archivedAt: renters.archivedAt,
        dietPreference: renters.dietPreference,
      })
      .from(renters)
      .where(eq(renters.pgId, pgId));

    const renterIds = pgRenters.map((r) => r.id);
    const awayByRenter = new Map<number, Array<{ startDate: string; endDate: string }>>();
    const monthlyByRenter = new Map<
      number,
      Array<{ yearMonth: string; mealType: MealType; repeatNextMonth: boolean }>
    >();
    const overridesByDateAndRenter = new Map<
      string,
      Map<number, Array<{ mealDate: string; mealType: MealType; optedIn: boolean }>>
    >();

    if (renterIds.length > 0) {
      const [awayRows, overrideRows, monthlyRows] = await Promise.all([
        db.select().from(awayDates).where(inArray(awayDates.renterId, renterIds)),
        db
          .select()
          .from(mealOverrides)
          .where(
            and(
              inArray(mealOverrides.renterId, renterIds),
              gte(mealOverrides.mealDate, startDate),
              lte(mealOverrides.mealDate, endDate),
            ),
          ),
        db.select().from(monthlyOptOuts).where(inArray(monthlyOptOuts.renterId, renterIds)),
      ]);

      for (const a of awayRows) {
        const list = awayByRenter.get(a.renterId) ?? [];
        list.push({ startDate: a.startDate, endDate: a.endDate });
        awayByRenter.set(a.renterId, list);
      }
      for (const m of monthlyRows) {
        const list = monthlyByRenter.get(m.renterId) ?? [];
        list.push({
          yearMonth: m.yearMonth,
          mealType: m.mealType as MealType,
          repeatNextMonth: m.repeatNextMonth,
        });
        monthlyByRenter.set(m.renterId, list);
      }
      for (const o of overrideRows) {
        let dateMap = overridesByDateAndRenter.get(o.mealDate);
        if (!dateMap) {
          dateMap = new Map();
          overridesByDateAndRenter.set(o.mealDate, dateMap);
        }
        const list = dateMap.get(o.renterId) ?? [];
        list.push({
          mealDate: o.mealDate,
          mealType: o.mealType as MealType,
          optedIn: o.optedIn,
        });
        dateMap.set(o.renterId, list);
      }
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
  } catch (error) {
    wrapDbError('getPg7DayForecast', error);
  }
}

export async function listBuildingsForPg(pgId: number) {
  if (!hasPostgresConfig()) return localStore.listBuildingsForPg(pgId);
  try {
    return await db
      .select()
      .from(buildings)
      .where(eq(buildings.pgId, pgId))
      .orderBy(asc(buildings.name));
  } catch (error) {
    wrapDbError('listBuildingsForPg', error);
  }
}

export async function createBuilding(pgId: number, name: string) {
  if (!hasPostgresConfig()) return localStore.createBuilding(pgId, name);
  try {
    const [row] = await db
      .insert(buildings)
      .values({ pgId, name: name.trim() })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createBuilding', error);
  }
}

export async function updateBuilding(
  pgId: number,
  buildingId: number,
  input: { name?: string; archived?: boolean },
) {
  if (!hasPostgresConfig()) return localStore.updateBuilding(pgId, buildingId, input);
  try {
    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) updateSet.name = input.name.trim();
    if (input.archived !== undefined) updateSet.archivedAt = input.archived ? new Date() : null;

    const [row] = await db
      .update(buildings)
      .set(updateSet)
      .where(and(eq(buildings.id, buildingId), eq(buildings.pgId, pgId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateBuilding', error);
  }
}

export async function listRentersForPg(pgId: number) {
  if (!hasPostgresConfig()) return localStore.listRentersForPg(pgId);
  try {
    return await db
      .select({
        id: renters.id,
        pgId: renters.pgId,
        buildingId: renters.buildingId,
        buildingName: buildings.name,
        name: renters.name,
        phone: renters.phone,
        email: renters.email,
        roomNumber: renters.roomNumber,
        dietPreference: renters.dietPreference,
        status: renters.status,
        archivedAt: renters.archivedAt,
        createdAt: renters.createdAt,
      })
      .from(renters)
      .innerJoin(buildings, eq(renters.buildingId, buildings.id))
      .where(eq(renters.pgId, pgId))
      .orderBy(asc(buildings.name), asc(renters.roomNumber), asc(renters.name));
  } catch (error) {
    wrapDbError('listRentersForPg', error);
  }
}

export async function createRenterByOwner(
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
  if (!hasPostgresConfig()) return localStore.createRenterByOwner(pgId, input);
  try {
    const buildingCheck = await db
      .select({ id: buildings.id })
      .from(buildings)
      .where(and(eq(buildings.id, input.buildingId), eq(buildings.pgId, pgId)))
      .limit(1);
    if (buildingCheck.length === 0) {
      throw new Error('Selected building does not belong to this PG.');
    }

    const email = input.email.trim().toLowerCase();
    const existingUser = await db.select().from(users).where(eq(users.email, email)).limit(1);

    const [created] = await db
      .insert(renters)
      .values({
        pgId,
        buildingId: input.buildingId,
        userId: existingUser[0]?.id ?? null,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email,
        roomNumber: input.roomNumber.trim(),
        dietPreference: normalizeDietPreference(input.dietPreference),
        status: 'approved',
      })
      .returning();

    return created;
  } catch (error) {
    if (error instanceof Error && error.message.includes('building')) throw error;
    wrapDbError('createRenterByOwner', error);
  }
}

export async function updateRenterByOwner(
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
  if (!hasPostgresConfig()) return localStore.updateRenterByOwner(pgId, renterId, input);
  try {
    if (input.buildingId !== undefined) {
      const buildingCheck = await db
        .select({ id: buildings.id })
        .from(buildings)
        .where(and(eq(buildings.id, input.buildingId), eq(buildings.pgId, pgId)))
        .limit(1);
      if (buildingCheck.length === 0) {
        throw new Error('Target building does not belong to this PG.');
      }
    }

    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) updateSet.name = input.name.trim();
    if (input.phone !== undefined) updateSet.phone = input.phone.trim();
    if (input.email !== undefined) updateSet.email = input.email.trim().toLowerCase();
    if (input.buildingId !== undefined) updateSet.buildingId = input.buildingId;
    if (input.roomNumber !== undefined) updateSet.roomNumber = input.roomNumber.trim();
    if (input.dietPreference !== undefined) {
      updateSet.dietPreference = normalizeDietPreference(input.dietPreference);
    }
    if (input.status !== undefined) updateSet.status = input.status;
    if (input.archived !== undefined) updateSet.archivedAt = input.archived ? new Date() : null;

    const [updated] = await db
      .update(renters)
      .set(updateSet)
      .where(and(eq(renters.id, renterId), eq(renters.pgId, pgId)))
      .returning();

    return updated ?? null;
  } catch (error) {
    if (error instanceof Error && error.message.includes('building')) throw error;
    wrapDbError('updateRenterByOwner', error);
  }
}

export async function listMenuForPg(pgId: number) {
  if (!hasPostgresConfig()) return localStore.listMenuForPg(pgId);
  try {
    return await db
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.pgId, pgId), isNull(menuItems.archivedAt)))
      .orderBy(asc(menuItems.dayOfWeek), asc(menuItems.id));
  } catch (error) {
    wrapDbError('listMenuForPg', error);
  }
}

export async function addMenuItem(
  pgId: number,
  input: { dayOfWeek: number; mealType: MealType; dishName: string },
) {
  if (!hasPostgresConfig()) return localStore.addMenuItem(pgId, input);
  try {
    const [row] = await db
      .insert(menuItems)
      .values({
        pgId,
        dayOfWeek: input.dayOfWeek,
        mealType: input.mealType,
        dishName: input.dishName.trim(),
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('addMenuItem', error);
  }
}

export async function updateMenuItem(
  pgId: number,
  itemId: number,
  input: { dishName?: string; archived?: boolean },
) {
  if (!hasPostgresConfig()) return localStore.updateMenuItem(pgId, itemId, input);
  try {
    const updateSet: Record<string, unknown> = {};
    if (input.dishName !== undefined) updateSet.dishName = input.dishName.trim();
    if (input.archived !== undefined) updateSet.archivedAt = input.archived ? new Date() : null;

    const [row] = await db
      .update(menuItems)
      .set(updateSet)
      .where(and(eq(menuItems.id, itemId), eq(menuItems.pgId, pgId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateMenuItem', error);
  }
}

export async function updatePgCutoffs(pgId: number, cutoffs: CutoffConfig) {
  if (!hasPostgresConfig()) return localStore.updatePgCutoffs(pgId, cutoffs);
  try {
    const [row] = await db
      .update(pgs)
      .set({
        breakfastCutoffTime: cutoffs.breakfastCutoffTime,
        breakfastCutoffPrevDay: cutoffs.breakfastCutoffPrevDay,
        lunchCutoffTime: cutoffs.lunchCutoffTime,
        dinnerCutoffTime: cutoffs.dinnerCutoffTime,
      })
      .where(eq(pgs.id, pgId))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updatePgCutoffs', error);
  }
}

export async function listNoticesForPg(pgId: number) {
  if (!hasPostgresConfig()) return localStore.listNoticesForPg(pgId);
  try {
    return await db
      .select()
      .from(kitchenNotices)
      .where(and(eq(kitchenNotices.pgId, pgId), isNull(kitchenNotices.archivedAt)))
      .orderBy(desc(kitchenNotices.pinned), desc(kitchenNotices.id));
  } catch (error) {
    wrapDbError('listNoticesForPg', error);
  }
}

export async function createKitchenNotice(
  pgId: number,
  input: { title: string; message: string; category: NoticeCategory; pinned?: boolean },
) {
  if (!hasPostgresConfig()) return localStore.createKitchenNotice(pgId, input);
  try {
    const [row] = await db
      .insert(kitchenNotices)
      .values({
        pgId,
        title: input.title.trim(),
        message: input.message.trim(),
        category: input.category,
        pinned: Boolean(input.pinned),
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createKitchenNotice', error);
  }
}

export async function updateKitchenNotice(
  pgId: number,
  noticeId: number,
  input: { pinned?: boolean; archived?: boolean },
) {
  if (!hasPostgresConfig()) return localStore.updateKitchenNotice(pgId, noticeId, input);
  try {
    const updateSet: Record<string, unknown> = {};
    if (input.pinned !== undefined) updateSet.pinned = input.pinned;
    if (input.archived !== undefined) updateSet.archivedAt = input.archived ? new Date() : null;
    const [row] = await db
      .update(kitchenNotices)
      .set(updateSet)
      .where(and(eq(kitchenNotices.id, noticeId), eq(kitchenNotices.pgId, pgId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateKitchenNotice', error);
  }
}

export async function getOwnerFeedbackSummary(pgId: number) {
  if (!hasPostgresConfig()) return localStore.getOwnerFeedbackSummary(pgId);
  try {
    const rows = await db
      .select({
        mealDate: mealFeedback.mealDate,
        mealType: mealFeedback.mealType,
        rating: mealFeedback.rating,
        tags: mealFeedback.tags,
        comment: mealFeedback.comment,
        createdAt: mealFeedback.createdAt,
      })
      .from(mealFeedback)
      .where(eq(mealFeedback.pgId, pgId))
      .orderBy(desc(mealFeedback.createdAt))
      .limit(100);
    return aggregateFeedbackSummary(rows);
  } catch (error) {
    wrapDbError('getOwnerFeedbackSummary', error);
  }
}

/* ==================== INVITE REGISTRATION (PUBLIC) ==================== */

export async function getInviteDetails(inviteToken: string) {
  if (!hasPostgresConfig()) return localStore.getInviteDetails(inviteToken);
  try {
    await ensureSeedData();
    const pgRows = await db
      .select({
        id: pgs.id,
        name: pgs.name,
        city: pgs.city,
        archivedAt: pgs.archivedAt,
      })
      .from(pgs)
      .where(eq(pgs.inviteToken, inviteToken))
      .limit(1);

    const pg = pgRows[0];
    if (!pg || pg.archivedAt) return null;

    const pgBuildings = await db
      .select({ id: buildings.id, name: buildings.name })
      .from(buildings)
      .where(and(eq(buildings.pgId, pg.id), isNull(buildings.archivedAt)))
      .orderBy(asc(buildings.name));

    return {
      pgName: pg.name,
      city: pg.city,
      buildings: pgBuildings,
    };
  } catch (error) {
    wrapDbError('getInviteDetails', error);
  }
}

export async function registerRenterViaInvite(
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
  if (!hasPostgresConfig()) return localStore.registerRenterViaInvite(inviteToken, input);
  try {
    const pgRows = await db
      .select()
      .from(pgs)
      .where(eq(pgs.inviteToken, inviteToken))
      .limit(1);
    const pg = pgRows[0];
    if (!pg || pg.archivedAt) {
      throw new Error('This invite link is no longer active.');
    }

    const buildingCheck = await db
      .select({ id: buildings.id })
      .from(buildings)
      .where(
        and(
          eq(buildings.id, input.buildingId),
          eq(buildings.pgId, pg.id),
          isNull(buildings.archivedAt),
        ),
      )
      .limit(1);
    if (buildingCheck.length === 0) {
      throw new Error('Selected building is not valid for this PG.');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const existingRenter = await db
      .select()
      .from(renters)
      .where(and(eq(renters.pgId, pg.id), eq(renters.email, normalizedEmail)))
      .limit(1);

    if (existingRenter.length > 0) {
      throw new Error('A registration with this email already exists for this PG.');
    }

    let existingUser = (
      await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1)
    )[0];

    if (!existingUser && input.password?.trim()) {
      const [createdUser] = await db
        .insert(users)
        .values({
          uid: `local-${crypto.randomUUID()}`,
          email: normalizedEmail,
          name: input.name.trim(),
          phone: input.phone.trim(),
          role: 'renter',
          passwordHash: hashPassword(input.password.trim()),
        })
        .returning({ id: users.id });
      existingUser = createdUser;
    }

    const [created] = await db
      .insert(renters)
      .values({
        pgId: pg.id,
        buildingId: input.buildingId,
        userId: existingUser?.id ?? null,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: normalizedEmail,
        roomNumber: input.roomNumber.trim(),
        dietPreference: normalizeDietPreference(input.dietPreference),
        status: 'pending',
      })
      .returning({
        id: renters.id,
        name: renters.name,
        status: renters.status,
      });

    return created;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('invite') ||
        error.message.includes('building') ||
        error.message.includes('registration'))
    ) {
      throw error;
    }
    wrapDbError('registerRenterViaInvite', error);
  }
}

/* ==================== RENTER QUERIES (SELF-ONLY) ==================== */

export async function getRenterDashboard(renterId: number, targetDate: string) {
  if (!hasPostgresConfig()) return localStore.getRenterDashboard(renterId, targetDate);
  try {
    const renterRows = await db
      .select({
        id: renters.id,
        pgId: renters.pgId,
        buildingId: renters.buildingId,
        buildingName: buildings.name,
        name: renters.name,
        phone: renters.phone,
        email: renters.email,
        roomNumber: renters.roomNumber,
        dietPreference: renters.dietPreference,
        status: renters.status,
        archivedAt: renters.archivedAt,
      })
      .from(renters)
      .innerJoin(buildings, eq(renters.buildingId, buildings.id))
      .where(eq(renters.id, renterId))
      .limit(1);

    const renter = renterRows[0];
    if (!renter) return null;

    const pg = await getPgById(renter.pgId);
    if (!pg) return null;

    const cutoffs: CutoffConfig = {
      breakfastCutoffTime: pg.breakfastCutoffTime,
      breakfastCutoffPrevDay: pg.breakfastCutoffPrevDay,
      lunchCutoffTime: pg.lunchCutoffTime,
      dinnerCutoffTime: pg.dinnerCutoffTime,
    };

    const dayOfWeek = getDayOfWeekFromDateStr(targetDate);
    const [weeklyMenu, awayRows, allOverrides, monthlyRows, notices, feedbackRows] =
      await Promise.all([
        db
          .select()
          .from(menuItems)
          .where(and(eq(menuItems.pgId, pg.id), isNull(menuItems.archivedAt)))
          .orderBy(asc(menuItems.dayOfWeek), asc(menuItems.id)),
        db
          .select()
          .from(awayDates)
          .where(eq(awayDates.renterId, renter.id))
          .orderBy(asc(awayDates.startDate)),
        db.select().from(mealOverrides).where(eq(mealOverrides.renterId, renter.id)),
        db
          .select()
          .from(monthlyOptOuts)
          .where(eq(monthlyOptOuts.renterId, renter.id))
          .orderBy(desc(monthlyOptOuts.yearMonth)),
        listNoticesForPg(pg.id),
        db
          .select()
          .from(mealFeedback)
          .where(and(eq(mealFeedback.renterId, renter.id), eq(mealFeedback.mealDate, targetDate))),
      ]);

    const menuRows = weeklyMenu.filter((m) => m.dayOfWeek === dayOfWeek);
    const overrideRows = allOverrides.filter((o) => o.mealDate === targetDate);
    const now = new Date();
    const istNow = getISTParts(now);

    const meals = MEAL_TYPES.map((mealType) => {
      const resolved = resolveMealStatus({
        mealDate: targetDate,
        mealType,
        awayDates: awayRows.map((a) => ({ startDate: a.startDate, endDate: a.endDate })),
        overrides: overrideRows.map((o) => ({
          mealDate: o.mealDate,
          mealType: o.mealType as MealType,
          optedIn: o.optedIn,
        })),
        monthlyOptOuts: monthlyRows.map((m) => ({
          yearMonth: m.yearMonth,
          mealType: m.mealType as MealType,
          repeatNextMonth: m.repeatNextMonth,
        })),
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
      awayDates: awayRows.map((a) => ({ startDate: a.startDate, endDate: a.endDate })),
      overrides: allOverrides.map((o) => ({
        mealDate: o.mealDate,
        mealType: o.mealType as MealType,
        optedIn: o.optedIn,
      })),
      monthlyOptOuts: monthlyRows.map((m) => ({
        yearMonth: m.yearMonth,
        mealType: m.mealType as MealType,
        repeatNextMonth: m.repeatNextMonth,
      })),
    });

    return {
      renter: {
        ...renter,
        dietPreference: normalizeDietPreference(renter.dietPreference),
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
      notices,
      monthlyOptOuts: monthlyRows,
      awayDates: awayRows,
      impactStats,
    };
  } catch (error) {
    wrapDbError('getRenterDashboard', error);
  }
}

export async function updateRenterSelfProfile(
  renterId: number,
  input: { dietPreference?: DietPreference; phone?: string },
) {
  if (!hasPostgresConfig()) return localStore.updateRenterSelfProfile(renterId, input);
  try {
    const updateSet: Record<string, unknown> = {};
    if (input.dietPreference !== undefined) {
      updateSet.dietPreference = normalizeDietPreference(input.dietPreference);
    }
    if (input.phone !== undefined && input.phone.trim()) {
      updateSet.phone = input.phone.trim();
    }
    const [updated] = await db
      .update(renters)
      .set(updateSet)
      .where(eq(renters.id, renterId))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateRenterSelfProfile', error);
  }
}

export async function setRenterMealOverride(
  renterId: number,
  mealDate: string,
  mealType: MealType,
  optedIn: boolean,
) {
  if (!hasPostgresConfig()) {
    return localStore.setRenterMealOverride(renterId, mealDate, mealType, optedIn);
  }
  try {
    const renterRows = await db
      .select({ id: renters.id, pgId: renters.pgId, status: renters.status, archivedAt: renters.archivedAt })
      .from(renters)
      .where(eq(renters.id, renterId))
      .limit(1);
    const renter = renterRows[0];
    if (!renter || renter.archivedAt || renter.status !== 'approved') {
      throw new Error('Only active approved renters can update meal preferences.');
    }

    const pg = await getPgById(renter.pgId);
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

    const awayRows = await db.select().from(awayDates).where(eq(awayDates.renterId, renterId));
    const isAway = awayRows.some((a) => mealDate >= a.startDate && mealDate <= a.endDate);
    if (isAway) {
      const err = new Error('This date is inside your away range. Remove or adjust away dates first.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const [saved] = await db
      .insert(mealOverrides)
      .values({
        renterId,
        mealDate,
        mealType,
        optedIn,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [mealOverrides.renterId, mealOverrides.mealDate, mealOverrides.mealType],
        set: { optedIn, updatedAt: new Date() },
      })
      .returning();

    return saved;
  } catch (error) {
    if (
      error instanceof Error &&
      ((error as Error & { statusCode?: number }).statusCode || error.message.includes('approved'))
    ) {
      throw error;
    }
    wrapDbError('setRenterMealOverride', error);
  }
}

export async function setRenterMonthlyOptOut(
  renterId: number,
  yearMonth: string,
  mealType: MealType,
  optedOut: boolean,
  repeatNextMonth: boolean,
) {
  if (!hasPostgresConfig()) {
    return localStore.setRenterMonthlyOptOut(
      renterId,
      yearMonth,
      mealType,
      optedOut,
      repeatNextMonth,
    );
  }
  try {
    if (!optedOut) {
      await db
        .delete(monthlyOptOuts)
        .where(
          and(
            eq(monthlyOptOuts.renterId, renterId),
            eq(monthlyOptOuts.yearMonth, yearMonth),
            eq(monthlyOptOuts.mealType, mealType),
          ),
        );
      return { removed: true };
    }

    const [saved] = await db
      .insert(monthlyOptOuts)
      .values({
        renterId,
        yearMonth,
        mealType,
        repeatNextMonth,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [monthlyOptOuts.renterId, monthlyOptOuts.yearMonth, monthlyOptOuts.mealType],
        set: { repeatNextMonth, updatedAt: new Date() },
      })
      .returning();

    return saved;
  } catch (error) {
    wrapDbError('setRenterMonthlyOptOut', error);
  }
}

export async function addRenterAwayDates(
  renterId: number,
  startDate: string,
  endDate: string,
) {
  if (!hasPostgresConfig()) return localStore.addRenterAwayDates(renterId, startDate, endDate);
  try {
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

    const [saved] = await db
      .insert(awayDates)
      .values({
        renterId,
        startDate,
        endDate,
      })
      .returning();

    return saved;
  } catch (error) {
    if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode) {
      throw error;
    }
    wrapDbError('addRenterAwayDates', error);
  }
}

export async function deleteRenterAwayDates(renterId: number, awayId: number) {
  if (!hasPostgresConfig()) return localStore.deleteRenterAwayDates(renterId, awayId);
  try {
    const existing = await db
      .select()
      .from(awayDates)
      .where(and(eq(awayDates.id, awayId), eq(awayDates.renterId, renterId)))
      .limit(1);

    if (existing.length === 0) return null;

    const todayIST = getISTParts().dateStr;
    if (existing[0].endDate < todayIST) {
      const err = new Error('Past away dates cannot be removed so historical counts stay unchanged.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    await db
      .delete(awayDates)
      .where(and(eq(awayDates.id, awayId), eq(awayDates.renterId, renterId)));

    return { deleted: true };
  } catch (error) {
    if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode) {
      throw error;
    }
    wrapDbError('deleteRenterAwayDates', error);
  }
}

export async function upsertRenterMealFeedback(
  renterId: number,
  input: { mealDate: string; mealType: MealType; rating: number; tags: string[]; comment: string },
) {
  if (!hasPostgresConfig()) return localStore.upsertRenterMealFeedback(renterId, input);
  try {
    const renterRows = await db
      .select({ id: renters.id, pgId: renters.pgId, status: renters.status, archivedAt: renters.archivedAt })
      .from(renters)
      .where(eq(renters.id, renterId))
      .limit(1);
    const renter = renterRows[0];
    if (!renter || renter.archivedAt || renter.status !== 'approved') {
      throw new Error('Only active approved renters can rate meals.');
    }

    const tagsArr = input.tags.slice(0, 4);
    const tagsStr = tagsArr.join(',');
    const [saved] = await db
      .insert(mealFeedback)
      .values({
        pgId: renter.pgId,
        renterId,
        mealDate: input.mealDate,
        mealType: input.mealType,
        rating: input.rating,
        tags: tagsStr,
        comment: input.comment.trim(),
      })
      .onConflictDoUpdate({
        target: [mealFeedback.renterId, mealFeedback.mealDate, mealFeedback.mealType],
        set: {
          rating: input.rating,
          tags: tagsStr,
          comment: input.comment.trim(),
        },
      })
      .returning();

    return {
      rating: saved.rating,
      tags: tagsArr,
      comment: saved.comment,
    };
  } catch (error) {
    wrapDbError('upsertRenterMealFeedback', error);
  }
}
