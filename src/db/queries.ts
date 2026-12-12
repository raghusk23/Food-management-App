import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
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
import { ensureSeedData } from './seed.ts';
import {
  computePgMealCounts,
  getDayOfWeekFromDateStr,
  getISTParts,
  getPreviousYearMonth,
  isMealLocked,
  MEAL_TYPES,
  resolveMealStatus,
  type CutoffConfig,
  type MealType,
} from '../lib/mealRules.ts';

const INITIAL_ADMIN_EMAIL = 'skarnoolraghavendra@gmail.com';

function wrapDbError(context: string, error: unknown): never {
  console.error(`[DB] ${context}:`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function syncAuthenticatedUser(uid: string, emailRaw: string, displayName?: string) {
  try {
    await ensureSeedData();
    const email = emailRaw.trim().toLowerCase();
    const fallbackName = displayName?.trim() || email.split('@')[0] || 'User';

    // 1. Check by Firebase UID
    const byUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (byUid.length > 0) {
      let current = byUid[0];
      if (email === INITIAL_ADMIN_EMAIL && current.role !== 'admin') {
        const [updated] = await db
          .update(users)
          .set({ role: 'admin', email })
          .where(eq(users.id, current.id))
          .returning();
        current = updated;
      }
      await linkRenterByEmail(current.id, current.email);
      return current;
    }

    // 2. Check if pre-provisioned by email (e.g. Owner login created by Admin, or Renter email)
    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail.length > 0) {
      const existing = byEmail[0];
      const nextRole = email === INITIAL_ADMIN_EMAIL ? 'admin' : existing.role;
      const [updated] = await db
        .update(users)
        .set({ uid, role: nextRole })
        .where(eq(users.id, existing.id))
        .returning();
      await linkRenterByEmail(updated.id, updated.email);
      return updated;
    }

    // 3. Create new user (admin if matches initial admin email, else renter)
    const initialRole = email === INITIAL_ADMIN_EMAIL ? 'admin' : 'renter';
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: fallbackName,
        phone: '',
        role: initialRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    await linkRenterByEmail(created.id, created.email);
    return created;
  } catch (error) {
    wrapDbError('syncAuthenticatedUser', error);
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
  try {
    await ensureSeedData();

    let effectiveRole: 'admin' | 'owner' | 'renter' =
      userRole === 'admin' || userRole === 'owner' || userRole === 'renter' ? userRole : 'renter';

    // Only verified admins can switch into owner/renter preview workspaces
    if (userRole === 'admin' && (previewRole === 'owner' || previewRole === 'renter' || previewRole === 'admin')) {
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

    let renterProfile =
      allRenters.find((r) => r.userId === userId && !r.archivedAt) ?? null;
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
                .slice(0, 10)
                .map((r) => ({ id: r.id, name: r.name, roomNumber: r.roomNumber })),
            }
          : null,
    };
  } catch (error) {
    wrapDbError('getUserWorkspaceContext', error);
  }
}

/* ==================== ADMIN QUERIES ==================== */

export async function listPgsForAdmin() {
  try {
    await ensureSeedData();
    const pgRows = await db.select().from(pgs).orderBy(asc(pgs.id));
    const ownerRows = await db.select().from(users);
    const bRows = await db.select().from(buildings);
    const rRows = await db.select().from(renters);

    const userById = new Map(ownerRows.map((u) => [u.id, u]));

    return pgRows.map((pg) => {
      const owner = pg.ownerUserId ? userById.get(pg.ownerUserId) : null;
      const activeBuildings = bRows.filter((b) => b.pgId === pg.id && !b.archivedAt).length;
      const activeRenters = rRows.filter(
        (r) => r.pgId === pg.id && r.status === 'approved' && !r.archivedAt,
      ).length;
      return {
        ...pg,
        owner: owner
          ? { id: owner.id, name: owner.name, email: owner.email, phone: owner.phone }
          : null,
        activeBuildings,
        activeRenters,
      };
    });
  } catch (error) {
    wrapDbError('listPgsForAdmin', error);
  }
}

export async function createPgWithOwner(input: {
  name: string;
  city: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
}) {
  try {
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    let ownerRow = (await db.select().from(users).where(eq(users.email, ownerEmail)).limit(1))[0];

    if (!ownerRow) {
      const [insertedOwner] = await db
        .insert(users)
        .values({
          uid: `pending-owner-${crypto.randomUUID()}`,
          email: ownerEmail,
          name: input.ownerName.trim(),
          phone: input.ownerPhone.trim(),
          role: 'owner',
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

    // Create default Building A so the owner can start immediately
    await db.insert(buildings).values({
      pgId: createdPg.id,
      name: 'Building A',
    });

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
    archived?: boolean;
  },
) {
  try {
    const existing = (await db.select().from(pgs).where(eq(pgs.id, pgId)).limit(1))[0];
    if (!existing) return null;

    let ownerUserId = existing.ownerUserId;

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

    return updated;
  } catch (error) {
    wrapDbError('updatePgByAdmin', error);
  }
}

/* ==================== OWNER QUERIES (PRIVACY-ENFORCED) ==================== */

export async function getPgById(pgId: number) {
  try {
    const rows = await db.select().from(pgs).where(eq(pgs.id, pgId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getPgById', error);
  }
}

/**
 * Privacy-preserving server function: computes meal totals, building-wise counts,
 * and away headcount (number only). NEVER returns individual renter opt-outs or away lists.
 */
export async function getPgCountsForDate(pgId: number, targetDate: string) {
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

export async function listBuildingsForPg(pgId: number) {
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

/**
 * Returns ONLY identity/housing info (name, phone, email, building, room, status, archivedAt).
 * Explicitly NEVER joins meal_overrides, monthly_opt_outs, or away_dates.
 */
export async function listRentersForPg(pgId: number) {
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
  },
) {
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
    status?: 'pending' | 'approved' | 'rejected';
    archived?: boolean;
  },
) {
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

/* ==================== INVITE REGISTRATION (PUBLIC) ==================== */

export async function getInviteDetails(inviteToken: string) {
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
  },
) {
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

    const existingUser = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const [created] = await db
      .insert(renters)
      .values({
        pgId: pg.id,
        buildingId: input.buildingId,
        userId: existingUser[0]?.id ?? null,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: normalizedEmail,
        roomNumber: input.roomNumber.trim(),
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
    const [menuRows, awayRows, overrideRows, monthlyRows] = await Promise.all([
      db
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.pgId, pg.id),
            eq(menuItems.dayOfWeek, dayOfWeek),
            isNull(menuItems.archivedAt),
          ),
        )
        .orderBy(asc(menuItems.id)),
      db
        .select()
        .from(awayDates)
        .where(eq(awayDates.renterId, renter.id))
        .orderBy(asc(awayDates.startDate)),
      db
        .select()
        .from(mealOverrides)
        .where(and(eq(mealOverrides.renterId, renter.id), eq(mealOverrides.mealDate, targetDate))),
      db
        .select()
        .from(monthlyOptOuts)
        .where(eq(monthlyOptOuts.renterId, renter.id))
        .orderBy(desc(monthlyOptOuts.yearMonth)),
    ]);

    const now = new Date();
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

      return {
        mealType,
        optedIn: resolved.optedIn,
        reason: resolved.reason,
        locked,
        dishes,
      };
    });

    return {
      renter,
      pg: {
        id: pg.id,
        name: pg.name,
        city: pg.city,
        cutoffs,
      },
      date: targetDate,
      serverNowIst: getISTParts(now),
      meals,
      monthlyOptOuts: monthlyRows,
      awayDates: awayRows,
    };
  } catch (error) {
    wrapDbError('getRenterDashboard', error);
  }
}

export async function setRenterMealOverride(
  renterId: number,
  mealDate: string,
  mealType: MealType,
  optedIn: boolean,
) {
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

    // Strict server-side cut-off enforcement in Asia/Kolkata
    if (isMealLocked(mealDate, mealType, cutoffs, new Date())) {
      const err = new Error(`Cut-off passed for ${mealType} on ${mealDate} (IST). Changes are locked.`);
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    // Check if renter is away on that date (away has highest priority)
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
    if (error instanceof Error && ((error as Error & { statusCode?: number }).statusCode || error.message.includes('approved'))) {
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
