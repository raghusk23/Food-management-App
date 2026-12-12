import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createSessionToken } from './src/lib/sessionToken.ts';
import {
  addMenuItem,
  addRenterAwayDates,
  authenticateWithPassword,
  createBuilding,
  createKitchenNotice,
  createPgWithOwner,
  createRenterByOwner,
  deleteRenterAwayDates,
  getInviteDetails,
  getOwnerFeedbackSummary,
  getPg7DayForecast,
  getPgById,
  getPgCountsForDate,
  getRenterDashboard,
  getUserWorkspaceContext,
  listAdminOverview,
  listBuildingsForPg,
  listMenuForPg,
  listNoticesForPg,
  listRentersForPg,
  registerRenterViaInvite,
  registerUserAccount,
  setRenterMealOverride,
  setRenterMonthlyOptOut,
  setUserPassword,
  syncAuthenticatedUser,
  updateBuilding,
  updateKitchenNotice,
  updateMenuItem,
  updatePgByAdmin,
  updatePgCutoffs,
  updateRenterByOwner,
  updateRenterSelfProfile,
  upsertRenterMealFeedback,
} from './src/db/queries.ts';
import {
  getISTParts,
  isValidDateStr,
  isValidTimeHHMM,
  isValidYearMonth,
  type DietPreference,
  type MealType,
} from './src/lib/mealRules.ts';
import { generateLayeredMenuPoster, type PosterEngine } from './src/server/posterSvg.ts';
import type { NoticeCategory } from './src/types/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function parsePreviewHeaders(req: AuthRequest) {
  const previewRole =
    typeof req.headers['x-preview-role'] === 'string' ? req.headers['x-preview-role'] : null;
  const previewPgRaw =
    typeof req.headers['x-preview-pg-id'] === 'string'
      ? Number(req.headers['x-preview-pg-id'])
      : NaN;
  const previewRenterRaw =
    typeof req.headers['x-preview-renter-id'] === 'string'
      ? Number(req.headers['x-preview-renter-id'])
      : NaN;
  return {
    previewRole,
    previewPgId: Number.isInteger(previewPgRaw) ? previewPgRaw : null,
    previewRenterId: Number.isInteger(previewRenterRaw) ? previewRenterRaw : null,
  };
}

async function resolveContext(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
  const dbUser = await syncAuthenticatedUser(uid, email, name);
  const { previewRole, previewPgId, previewRenterId } = parsePreviewHeaders(req);
  const workspace = await getUserWorkspaceContext(
    dbUser.id,
    dbUser.role,
    previewRole,
    previewPgId,
    previewRenterId,
  );
  return { dbUser, workspace };
}

function sendError(res: express.Response, error: unknown, fallback = 'Request failed') {
  const statusCode =
    error instanceof Error &&
    typeof (error as Error & { statusCode?: number }).statusCode === 'number'
      ? (error as Error & { statusCode?: number }).statusCode!
      : 500;
  const message = error instanceof Error ? error.message : fallback;
  if (statusCode >= 500) {
    console.error('[API Error]', error);
  }
  res.status(statusCode).json({ error: message });
}

function serializeAuthUser(u: {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: string;
  passwordHash?: string | null;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone,
    role: u.role,
    hasPassword: Boolean(u.passwordHash),
  };
}

/* ==================== CREDENTIAL AUTH ROUTES ==================== */

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(4).max(128),
  portal: z.enum(['user', 'admin']).default('user'),
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const dbUser = await authenticateWithPassword(
      parsed.data.email,
      parsed.data.password,
      parsed.data.portal,
    );
    const workspace = await getUserWorkspaceContext(dbUser.id, dbUser.role);
    const token = createSessionToken({
      uid: dbUser.uid,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
    });
    res.json({
      token,
      user: serializeAuthUser(dbUser),
      workspace,
      istNow: getISTParts(),
    });
  } catch (error) {
    sendError(res, error, 'Login failed.');
  }
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(6).max(128),
  inviteToken: z.string().trim().max(100).optional(),
  buildingId: z.number().int().positive().optional(),
  roomNumber: z.string().trim().max(30).optional(),
  dietPreference: z.enum(['veg', 'non_veg', 'eggetarian', 'jain']).optional(),
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide valid name, phone, email, and a password of at least 6 characters.',
      });
      return;
    }
    const { user: dbUser, invitePgName } = await registerUserAccount({
      ...parsed.data,
      dietPreference: parsed.data.dietPreference as DietPreference | undefined,
    });
    const workspace = await getUserWorkspaceContext(dbUser.id, dbUser.role);
    const token = createSessionToken({
      uid: dbUser.uid,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
    });
    res.status(201).json({
      token,
      user: serializeAuthUser(dbUser),
      workspace,
      istNow: getISTParts(),
      message: invitePgName
        ? `Account created and submitted to ${invitePgName} for owner approval.`
        : 'Account created! Use your PG invite link if your PG has not linked your email yet.',
    });
  } catch (error) {
    sendError(res, error, 'Registration failed.');
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dbUser } = await resolveContext(req);
    const parsed = z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(6).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    await setUserPassword(dbUser.id, parsed.data.currentPassword, parsed.data.newPassword);
    res.json({ updated: true });
  } catch (error) {
    sendError(res, error, 'Could not update password.');
  }
});

/* ==================== PUBLIC INVITE ROUTES ==================== */

app.get('/api/invites/:token', async (req, res) => {
  try {
    const token = String(req.params.token ?? '').trim();
    if (!token || token.length > 100) {
      res.status(400).json({ error: 'Invalid invite link.' });
      return;
    }
    const details = await getInviteDetails(token);
    if (!details) {
      res.status(404).json({ error: 'Invite link not found or PG is archived.' });
      return;
    }
    res.json(details);
  } catch (error) {
    sendError(res, error, 'Could not load invite details');
  }
});

const inviteRegisterSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().email().max(160),
  buildingId: z.number().int().positive(),
  roomNumber: z.string().trim().min(1).max(30),
  password: z.string().min(6).max(128).optional(),
  dietPreference: z.enum(['veg', 'non_veg', 'eggetarian', 'jain']).optional(),
});

app.post('/api/invites/:token/register', async (req, res) => {
  try {
    const token = String(req.params.token ?? '').trim();
    const parsed = inviteRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Please provide valid name, phone, email, building, and room number.',
      });
      return;
    }
    const created = await registerRenterViaInvite(token, {
      ...parsed.data,
      dietPreference: parsed.data.dietPreference as DietPreference | undefined,
    });
    res.status(201).json({
      renter: created,
      message: 'Registration submitted. Your PG owner will approve your access shortly.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Registration failed';
    const isClientErr =
      message.includes('invite') ||
      message.includes('building') ||
      message.includes('registration');
    res.status(isClientErr ? 400 : 500).json({ error: message });
  }
});

/* ==================== AUTH / SESSION CONTEXT ==================== */

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dbUser, workspace } = await resolveContext(req);
    const loginPortal =
      typeof req.headers['x-login-portal'] === 'string' ? req.headers['x-login-portal'] : 'user';
    if (loginPortal === 'admin' && dbUser.role !== 'admin') {
      res.status(403).json({
        error: `This Google account (${dbUser.email}) is registered as ${dbUser.role}, not Admin. Please sign in via User Login.`,
      });
      return;
    }
    res.json({
      user: serializeAuthUser(dbUser),
      workspace,
      istNow: getISTParts(),
    });
  } catch (error) {
    sendError(res, error, 'Failed to load profile');
  }
});

/* ==================== ADMIN ROUTES ==================== */

app.get('/api/admin/pgs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dbUser } = await resolveContext(req);
    if (dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }
    const overview = await listAdminOverview();
    res.json(overview);
  } catch (error) {
    sendError(res, error, 'Failed to load PGs');
  }
});

const createPgSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().email().max(160),
  ownerPhone: z.string().trim().min(7).max(20),
  ownerPassword: z.string().min(6).max(128).optional().or(z.literal('')),
});

app.post('/api/admin/pgs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dbUser } = await resolveContext(req);
    if (dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }
    const parsed = createPgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill in PG name, city, and owner contact details.' });
      return;
    }
    const created = await createPgWithOwner(
      {
        ...parsed.data,
        ownerPassword: parsed.data.ownerPassword || undefined,
      },
      { userId: dbUser.id, email: dbUser.email },
    );
    res.status(201).json(created);
  } catch (error) {
    sendError(res, error, 'Failed to create PG');
  }
});

const updatePgSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  ownerEmail: z.string().trim().email().max(160).optional(),
  ownerPhone: z.string().trim().max(20).optional(),
  ownerPassword: z.string().min(6).max(128).optional().or(z.literal('')),
  archived: z.boolean().optional(),
});

app.patch('/api/admin/pgs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dbUser } = await resolveContext(req);
    if (dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }
    const pgId = Number(req.params.id);
    if (!Number.isInteger(pgId) || pgId <= 0) {
      res.status(400).json({ error: 'Invalid PG id.' });
      return;
    }
    const parsed = updatePgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PG update fields.' });
      return;
    }
    const updated = await updatePgByAdmin(
      pgId,
      {
        ...parsed.data,
        ownerPassword: parsed.data.ownerPassword || undefined,
      },
      { userId: dbUser.id, email: dbUser.email },
    );
    if (!updated) {
      res.status(404).json({ error: 'PG not found.' });
      return;
    }
    res.json({ pg: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update PG');
  }
});

/* ==================== OWNER ROUTES (PRIVACY-ENFORCED) ==================== */

async function requireOwnerPg(req: AuthRequest, res: express.Response): Promise<number | null> {
  const { workspace } = await resolveContext(req);
  if (workspace.effectiveRole !== 'owner' || !workspace.ownerPgId) {
    res.status(403).json({ error: 'Forbidden: PG Owner access required.' });
    return null;
  }
  return workspace.ownerPgId;
}

app.get('/api/owner/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;

    const istNow = getISTParts();
    const dateQuery = typeof req.query.date === 'string' ? req.query.date : istNow.dateStr;
    if (!isValidDateStr(dateQuery)) {
      res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD).' });
      return;
    }

    const [pg, counts, forecast7d, pgBuildings, pgRenters, pgMenu, notices, feedbackSummary] =
      await Promise.all([
        getPgById(pgId),
        getPgCountsForDate(pgId, dateQuery),
        getPg7DayForecast(pgId, istNow.dateStr),
        listBuildingsForPg(pgId),
        listRentersForPg(pgId),
        listMenuForPg(pgId),
        listNoticesForPg(pgId),
        getOwnerFeedbackSummary(pgId),
      ]);

    if (!pg) {
      res.status(404).json({ error: 'PG not found.' });
      return;
    }

    res.json({
      pg: {
        id: pg.id,
        name: pg.name,
        city: pg.city,
        inviteToken: pg.inviteToken,
        cutoffs: {
          breakfastCutoffTime: pg.breakfastCutoffTime,
          breakfastCutoffPrevDay: pg.breakfastCutoffPrevDay,
          lunchCutoffTime: pg.lunchCutoffTime,
          dinnerCutoffTime: pg.dinnerCutoffTime,
        },
      },
      counts,
      forecast7d,
      buildings: pgBuildings,
      renters: pgRenters,
      menuItems: pgMenu,
      notices,
      feedbackSummary,
      istNow,
    });
  } catch (error) {
    sendError(res, error, 'Failed to load owner dashboard');
  }
});

app.get('/api/owner/counts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const dateQuery = typeof req.query.date === 'string' ? req.query.date : getISTParts().dateStr;
    if (!isValidDateStr(dateQuery)) {
      res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD).' });
      return;
    }
    const counts = await getPgCountsForDate(pgId, dateQuery);
    res.json({ counts, istNow: getISTParts() });
  } catch (error) {
    sendError(res, error, 'Failed to load meal counts');
  }
});

app.post('/api/owner/buildings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Building name is required.' });
      return;
    }
    const building = await createBuilding(pgId, parsed.data.name);
    res.status(201).json({ building });
  } catch (error) {
    sendError(res, error, 'Failed to create building');
  }
});

app.patch('/api/owner/buildings/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const buildingId = Number(req.params.id);
    if (!Number.isInteger(buildingId) || buildingId <= 0) {
      res.status(400).json({ error: 'Invalid building id.' });
      return;
    }
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        archived: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid building update payload.' });
      return;
    }
    const updated = await updateBuilding(pgId, buildingId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Building not found.' });
      return;
    }
    res.json({ building: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update building');
  }
});

app.post('/api/owner/renters', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const parsed = inviteRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid renter name, phone, email, building, and room.' });
      return;
    }
    const created = await createRenterByOwner(pgId, {
      ...parsed.data,
      dietPreference: parsed.data.dietPreference as DietPreference | undefined,
    });
    res.status(201).json({ renter: created });
  } catch (error) {
    sendError(res, error, 'Failed to add renter');
  }
});

app.patch('/api/owner/renters/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const renterId = Number(req.params.id);
    if (!Number.isInteger(renterId) || renterId <= 0) {
      res.status(400).json({ error: 'Invalid renter id.' });
      return;
    }
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        phone: z.string().trim().min(7).max(20).optional(),
        email: z.string().trim().email().max(160).optional(),
        buildingId: z.number().int().positive().optional(),
        roomNumber: z.string().trim().min(1).max(30).optional(),
        dietPreference: z.enum(['veg', 'non_veg', 'eggetarian', 'jain']).optional(),
        status: z.enum(['pending', 'approved', 'rejected']).optional(),
        archived: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid renter update fields.' });
      return;
    }
    const updated = await updateRenterByOwner(pgId, renterId, {
      ...parsed.data,
      dietPreference: parsed.data.dietPreference as DietPreference | undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Renter not found.' });
      return;
    }
    res.json({ renter: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update renter');
  }
});

app.post('/api/owner/menu', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const parsed = z
      .object({
        dayOfWeek: z.number().int().min(0).max(6),
        mealType: z.enum(['breakfast', 'lunch', 'dinner']),
        dishName: z.string().trim().min(1).max(100),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide day, meal, and dish name.' });
      return;
    }
    const item = await addMenuItem(pgId, parsed.data);
    res.status(201).json({ item });
  } catch (error) {
    sendError(res, error, 'Failed to add menu dish');
  }
});

app.patch('/api/owner/menu/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Invalid menu item id.' });
      return;
    }
    const parsed = z
      .object({
        dishName: z.string().trim().min(1).max(100).optional(),
        archived: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid menu item payload.' });
      return;
    }
    const item = await updateMenuItem(pgId, itemId, parsed.data);
    if (!item) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }
    res.json({ item });
  } catch (error) {
    sendError(res, error, 'Failed to update menu dish');
  }
});

app.put('/api/owner/cutoffs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const parsed = z
      .object({
        breakfastCutoffTime: z.string().refine(isValidTimeHHMM),
        breakfastCutoffPrevDay: z.boolean(),
        lunchCutoffTime: z.string().refine(isValidTimeHHMM),
        dinnerCutoffTime: z.string().refine(isValidTimeHHMM),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid 24-hour times (HH:mm) for all meals.' });
      return;
    }
    const pg = await updatePgCutoffs(pgId, parsed.data);
    res.json({
      cutoffs: {
        breakfastCutoffTime: pg!.breakfastCutoffTime,
        breakfastCutoffPrevDay: pg!.breakfastCutoffPrevDay,
        lunchCutoffTime: pg!.lunchCutoffTime,
        dinnerCutoffTime: pg!.dinnerCutoffTime,
      },
    });
  } catch (error) {
    sendError(res, error, 'Failed to update cut-off times');
  }
});

app.post('/api/owner/notices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(100),
        message: z.string().trim().min(3).max(320),
        category: z.enum(['special', 'cutoff', 'maintenance', 'general']).default('general'),
        pinned: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a notice title and message.' });
      return;
    }
    const notice = await createKitchenNotice(pgId, {
      ...parsed.data,
      category: parsed.data.category as NoticeCategory,
    });
    res.status(201).json({ notice });
  } catch (error) {
    sendError(res, error, 'Failed to create kitchen notice');
  }
});

app.patch('/api/owner/notices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      res.status(400).json({ error: 'Invalid notice id.' });
      return;
    }
    const parsed = z
      .object({
        pinned: z.boolean().optional(),
        archived: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notice update payload.' });
      return;
    }
    const notice = await updateKitchenNotice(pgId, noticeId, parsed.data);
    if (!notice) {
      res.status(404).json({ error: 'Notice not found.' });
      return;
    }
    res.json({ notice });
  } catch (error) {
    sendError(res, error, 'Failed to update kitchen notice');
  }
});

/* ==================== OWNER LAYERED SVG MENU BOARD STUDIO ==================== */

app.post('/api/owner/menu-poster', requireAuth, async (req: AuthRequest, res) => {
  try {
    const pgId = await requireOwnerPg(req, res);
    if (!pgId) return;

    const parsed = z
      .object({
        engine: z.enum(['template', 'gemini_free', 'nano_banana_3']).default('template'),
        customNote: z.string().trim().max(160).optional(),
        themeColor: z.string().trim().max(20).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid poster generation options.' });
      return;
    }

    const [pg, items] = await Promise.all([getPgById(pgId), listMenuForPg(pgId)]);
    if (!pg) {
      res.status(404).json({ error: 'PG not found.' });
      return;
    }

    const menuByDay = [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
      dayOfWeek: dow,
      breakfast: items
        .filter((i) => i.dayOfWeek === dow && i.mealType === 'breakfast')
        .map((i) => i.dishName),
      lunch: items
        .filter((i) => i.dayOfWeek === dow && i.mealType === 'lunch')
        .map((i) => i.dishName),
      dinner: items
        .filter((i) => i.dayOfWeek === dow && i.mealType === 'dinner')
        .map((i) => i.dishName),
    }));

    const result = await generateLayeredMenuPoster(
      {
        pgName: pg.name,
        city: pg.city,
        cutoffs: {
          breakfastCutoffTime: pg.breakfastCutoffTime,
          breakfastCutoffPrevDay: pg.breakfastCutoffPrevDay,
          lunchCutoffTime: pg.lunchCutoffTime,
          dinnerCutoffTime: pg.dinnerCutoffTime,
        },
        menuByDay,
        customNote: parsed.data.customNote,
        themeColor: parsed.data.themeColor,
      },
      parsed.data.engine as PosterEngine,
    );

    res.json(result);
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : 'Could not generate layered SVG poster.';
    const status =
      rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY')
          ? 403
          : 500;
    res.status(status).json({ error: rawMsg });
  }
});

/* ==================== RENTER ROUTES (SELF-ONLY) ==================== */

async function requireRenterId(req: AuthRequest, res: express.Response): Promise<number | null> {
  const { workspace } = await resolveContext(req);
  if (workspace.effectiveRole !== 'renter' || !workspace.renterId) {
    res.status(403).json({ error: 'Forbidden: Active renter profile required.' });
    return null;
  }
  return workspace.renterId;
}

app.get('/api/renter/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const dateQuery = typeof req.query.date === 'string' ? req.query.date : getISTParts().dateStr;
    if (!isValidDateStr(dateQuery)) {
      res.status(400).json({ error: 'Invalid date format (expected YYYY-MM-DD).' });
      return;
    }
    const dashboard = await getRenterDashboard(renterId, dateQuery);
    if (!dashboard) {
      res.status(404).json({ error: 'Renter profile not found.' });
      return;
    }
    res.json(dashboard);
  } catch (error) {
    sendError(res, error, 'Failed to load renter meals');
  }
});

app.patch('/api/renter/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const parsed = z
      .object({
        dietPreference: z.enum(['veg', 'non_veg', 'eggetarian', 'jain']).optional(),
        phone: z.string().trim().min(7).max(20).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    const updated = await updateRenterSelfProfile(renterId, {
      ...parsed.data,
      dietPreference: parsed.data.dietPreference as DietPreference | undefined,
    });
    res.json({ renter: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update profile');
  }
});

app.put('/api/renter/meal-override', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const parsed = z
      .object({
        mealDate: z.string().refine(isValidDateStr),
        mealType: z.enum(['breakfast', 'lunch', 'dinner']),
        optedIn: z.boolean(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid meal preference request.' });
      return;
    }
    const saved = await setRenterMealOverride(
      renterId,
      parsed.data.mealDate,
      parsed.data.mealType as MealType,
      parsed.data.optedIn,
    );
    res.json({ override: saved });
  } catch (error) {
    sendError(res, error, 'Failed to update meal choice');
  }
});

app.put('/api/renter/monthly-opt-out', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const parsed = z
      .object({
        yearMonth: z.string().refine(isValidYearMonth),
        mealType: z.enum(['breakfast', 'lunch', 'dinner']),
        optedOut: z.boolean(),
        repeatNextMonth: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid monthly opt-out settings.' });
      return;
    }
    const result = await setRenterMonthlyOptOut(
      renterId,
      parsed.data.yearMonth,
      parsed.data.mealType as MealType,
      parsed.data.optedOut,
      parsed.data.repeatNextMonth,
    );
    res.json({ monthlyOptOut: result });
  } catch (error) {
    sendError(res, error, 'Failed to update monthly opt-out');
  }
});

app.post('/api/renter/away-dates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const parsed = z
      .object({
        startDate: z.string().refine(isValidDateStr),
        endDate: z.string().refine(isValidDateStr),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid start and end dates (YYYY-MM-DD).' });
      return;
    }
    const saved = await addRenterAwayDates(renterId, parsed.data.startDate, parsed.data.endDate);
    res.status(201).json({ awayDate: saved });
  } catch (error) {
    sendError(res, error, 'Failed to save away dates');
  }
});

app.delete('/api/renter/away-dates/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const awayId = Number(req.params.id);
    if (!Number.isInteger(awayId) || awayId <= 0) {
      res.status(400).json({ error: 'Invalid away date id.' });
      return;
    }
    const result = await deleteRenterAwayDates(renterId, awayId);
    if (!result) {
      res.status(404).json({ error: 'Away date range not found.' });
      return;
    }
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Failed to delete away dates');
  }
});

app.put('/api/renter/feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    const renterId = await requireRenterId(req, res);
    if (!renterId) return;
    const parsed = z
      .object({
        mealDate: z.string().refine(isValidDateStr),
        mealType: z.enum(['breakfast', 'lunch', 'dinner']),
        rating: z.number().int().min(1).max(5),
        tags: z.array(z.string().trim().max(32)).max(4).default([]),
        comment: z.string().trim().max(240).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a star rating between 1 and 5.' });
      return;
    }
    const saved = await upsertRenterMealFeedback(renterId, {
      ...parsed.data,
      mealType: parsed.data.mealType as MealType,
    });
    res.json({ feedback: saved });
  } catch (error) {
    sendError(res, error, 'Failed to save meal feedback');
  }
});

/* ==================== VITE DEV / PROD STATIC SERVING ==================== */

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ThaliCount server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
