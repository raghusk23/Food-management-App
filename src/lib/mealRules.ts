export type MealType = 'breakfast' | 'lunch' | 'dinner';

export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner'];

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

export type DietPreference = 'veg' | 'non_veg' | 'eggetarian' | 'jain';

export const DIET_PREFERENCES: DietPreference[] = ['veg', 'non_veg', 'eggetarian', 'jain'];

export const DIET_LABELS: Record<DietPreference, string> = {
  veg: 'Pure Veg',
  non_veg: 'Veg + Non-Veg',
  eggetarian: 'Eggetarian',
  jain: 'Jain (No Onion/Garlic)',
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const SHORT_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

// Asia/Kolkata (IST) is fixed at UTC+05:30 with no Daylight Saving Time.
export const IST_OFFSET_MINUTES = 330;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;

export interface CutoffConfig {
  breakfastCutoffTime: string; // HH:mm
  breakfastCutoffPrevDay: boolean;
  lunchCutoffTime: string; // HH:mm
  dinnerCutoffTime: string; // HH:mm
}

export const DEFAULT_CUTOFFS: CutoffConfig = {
  breakfastCutoffTime: '21:00',
  breakfastCutoffPrevDay: true,
  lunchCutoffTime: '08:00',
  dinnerCutoffTime: '14:00',
};

export interface AwayRange {
  id?: number;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
}

export interface MealOverrideInput {
  mealDate: string; // YYYY-MM-DD
  mealType: MealType;
  optedIn: boolean;
}

export interface MonthlyOptOutInput {
  yearMonth: string; // YYYY-MM
  mealType: MealType;
  repeatNextMonth: boolean;
}

export type MealStatusReason =
  | 'away'
  | 'single_day_in'
  | 'single_day_out'
  | 'monthly_opt_out'
  | 'monthly_repeat'
  | 'default';

export interface ResolvedMealStatus {
  optedIn: boolean;
  reason: MealStatusReason;
}

export interface BuildingCount {
  buildingId: number;
  buildingName: string;
  count: number;
}

export interface MealCountSummary {
  total: number;
  byBuilding: BuildingCount[];
  byDiet?: Record<DietPreference, number>;
}

export interface CutoffCountdown {
  locked: boolean;
  remainingMinutes: number;
  urgent: boolean;
  label: string;
}

export interface PgDailyCounts {
  date: string;
  totalActiveRenters: number;
  awayCount: number;
  meals: Record<MealType, MealCountSummary>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidYearMonth(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const [, m] = value.split('-').map(Number);
  return m >= 1 && m <= 12;
}

export function isValidTimeHHMM(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function getISTParts(now: Date = new Date()) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const seconds = shifted.getUTCSeconds();
  const dayOfWeek = shifted.getUTCDay();
  const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
  const yearMonth = `${year}-${pad2(month)}`;
  return {
    year,
    month,
    day,
    hours,
    minutes,
    seconds,
    dayOfWeek,
    dateStr,
    yearMonth,
    epochMs: now.getTime(),
  };
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function getPreviousYearMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (m === 1) {
    return `${y - 1}-12`;
  }
  return `${y}-${pad2(m - 1)}`;
}

export function getNextYearMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (m === 12) {
    return `${y + 1}-01`;
  }
  return `${y}-${pad2(m + 1)}`;
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${d} ${SHORT_MONTH_NAMES[m - 1]}`;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, m] = hhmm.split(':').map(Number);
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${pad2(m)} ${suffix}`;
}

/**
 * Returns the exact UTC epoch millisecond at which a meal locks in Asia/Kolkata.
 */
export function getCutoffInstantMs(
  mealDate: string,
  mealType: MealType,
  cutoffs: CutoffConfig = DEFAULT_CUTOFFS,
): number {
  let cutoffDateStr = mealDate;
  let cutoffTime = cutoffs.dinnerCutoffTime;

  if (mealType === 'breakfast') {
    cutoffTime = cutoffs.breakfastCutoffTime;
    if (cutoffs.breakfastCutoffPrevDay) {
      cutoffDateStr = addDaysToDateStr(mealDate, -1);
    }
  } else if (mealType === 'lunch') {
    cutoffTime = cutoffs.lunchCutoffTime;
  } else {
    cutoffTime = cutoffs.dinnerCutoffTime;
  }

  const [y, m, d] = cutoffDateStr.split('-').map(Number);
  const [hh, mm] = cutoffTime.split(':').map(Number);
  // Convert IST local timestamp to UTC epoch milliseconds
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - IST_OFFSET_MS;
}

export function isMealLocked(
  mealDate: string,
  mealType: MealType,
  cutoffs: CutoffConfig = DEFAULT_CUTOFFS,
  now: Date = new Date(),
): boolean {
  const cutoffMs = getCutoffInstantMs(mealDate, mealType, cutoffs);
  return now.getTime() >= cutoffMs;
}

export function formatCutoffLabel(mealType: MealType, cutoffs: CutoffConfig = DEFAULT_CUTOFFS): string {
  if (mealType === 'breakfast') {
    const t = formatTime12h(cutoffs.breakfastCutoffTime);
    return cutoffs.breakfastCutoffPrevDay ? `${t} prev day` : `${t} same day`;
  }
  if (mealType === 'lunch') {
    return `${formatTime12h(cutoffs.lunchCutoffTime)} same day`;
  }
  return `${formatTime12h(cutoffs.dinnerCutoffTime)} same day`;
}

/**
 * Returns live IST cut-off countdown status for UI urgency badges.
 */
export function getCutoffCountdown(
  mealDate: string,
  mealType: MealType,
  cutoffs: CutoffConfig = DEFAULT_CUTOFFS,
  now: Date = new Date(),
): CutoffCountdown {
  const cutoffMs = getCutoffInstantMs(mealDate, mealType, cutoffs);
  const diffMs = cutoffMs - now.getTime();
  if (diffMs <= 0) {
    return {
      locked: true,
      remainingMinutes: 0,
      urgent: false,
      label: 'Locked',
    };
  }
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  let label = '';
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    label = remH > 0 ? `Closes in ${days}d ${remH}h` : `Closes in ${days}d`;
  } else if (hours > 0) {
    label = mins > 0 ? `Closes in ${hours}h ${mins}m` : `Closes in ${hours}h`;
  } else {
    label = `Closes in ${mins}m`;
  }
  return {
    locked: false,
    remainingMinutes: totalMinutes,
    urgent: totalMinutes <= 90,
    label,
  };
}

/**
 * Evaluates a renter's meal status using the strict priority order:
 * 1. Away dates (pauses all meals)
 * 2. Single-day override (single-day opt-in overrides monthly opt-out)
 * 3. Monthly opt-out (for target month or previous month with repeatNextMonth)
 * 4. Default (opted in)
 */
export function resolveMealStatus(params: {
  mealDate: string;
  mealType: MealType;
  awayDates: AwayRange[];
  overrides: MealOverrideInput[];
  monthlyOptOuts: MonthlyOptOutInput[];
}): ResolvedMealStatus {
  const { mealDate, mealType, awayDates, overrides, monthlyOptOuts } = params;

  // Priority 1: Away dates
  const isAway = awayDates.some(
    (range) => mealDate >= range.startDate && mealDate <= range.endDate,
  );
  if (isAway) {
    return { optedIn: false, reason: 'away' };
  }

  // Priority 2: Single-day choice (overrides monthly opt-out)
  const override = overrides.find(
    (o) => o.mealDate === mealDate && o.mealType === mealType,
  );
  if (override) {
    return {
      optedIn: override.optedIn,
      reason: override.optedIn ? 'single_day_in' : 'single_day_out',
    };
  }

  // Priority 3: Monthly opt-out (current month or repeated from previous month)
  const targetYM = mealDate.slice(0, 7);
  const prevYM = getPreviousYearMonth(targetYM);

  const exactMonthly = monthlyOptOuts.find(
    (m) => m.yearMonth === targetYM && m.mealType === mealType,
  );
  if (exactMonthly) {
    return { optedIn: false, reason: 'monthly_opt_out' };
  }

  const repeatedMonthly = monthlyOptOuts.find(
    (m) => m.yearMonth === prevYM && m.mealType === mealType && m.repeatNextMonth,
  );
  if (repeatedMonthly) {
    return { optedIn: false, reason: 'monthly_repeat' };
  }

  // Priority 4: Default (opted in)
  return { optedIn: true, reason: 'default' };
}

export interface CountableBuilding {
  id: number;
  name: string;
  archivedAt: Date | string | null;
}

export interface CountableRenter {
  id: number;
  buildingId: number;
  status: string;
  archivedAt: Date | string | null;
  dietPreference?: string | null;
}

export function normalizeDietPreference(value?: string | null): DietPreference {
  if (value === 'non_veg' || value === 'eggetarian' || value === 'jain' || value === 'veg') {
    return value;
  }
  return 'veg';
}

function isActiveOnDateIST(archivedAt: Date | string | null, targetDate: string): boolean {
  if (!archivedAt) return true;
  const archivedDate = typeof archivedAt === 'string' ? new Date(archivedAt) : archivedAt;
  const archivedIST = getISTParts(archivedDate).dateStr;
  // Records archived on a later date remain counted for historical dates so past counts never change
  return archivedIST > targetDate;
}

/**
 * Pure server-side count aggregator. Never emits individual renter identifiers.
 */
export function computePgMealCounts(params: {
  targetDate: string;
  buildings: CountableBuilding[];
  renters: CountableRenter[];
  awayByRenter: Map<number, AwayRange[]>;
  overridesByRenter: Map<number, MealOverrideInput[]>;
  monthlyByRenter: Map<number, MonthlyOptOutInput[]>;
}): PgDailyCounts {
  const { targetDate, buildings, renters, awayByRenter, overridesByRenter, monthlyByRenter } = params;

  const activeBuildings = buildings
    .filter((b) => isActiveOnDateIST(b.archivedAt, targetDate))
    .sort((a, b) => a.name.localeCompare(b.name));

  const activeBuildingIds = new Set(activeBuildings.map((b) => b.id));

  const eligibleRenters = renters.filter(
    (r) =>
      r.status === 'approved' &&
      isActiveOnDateIST(r.archivedAt, targetDate) &&
      activeBuildingIds.has(r.buildingId),
  );

  let awayCount = 0;
  for (const r of eligibleRenters) {
    const away = awayByRenter.get(r.id) ?? [];
    if (away.some((a) => targetDate >= a.startDate && targetDate <= a.endDate)) {
      awayCount += 1;
    }
  }

  const meals = {} as Record<MealType, MealCountSummary>;

  for (const mealType of MEAL_TYPES) {
    const buildingTotals = new Map<number, number>();
    for (const b of activeBuildings) {
      buildingTotals.set(b.id, 0);
    }
    const dietTotals: Record<DietPreference, number> = {
      veg: 0,
      non_veg: 0,
      eggetarian: 0,
      jain: 0,
    };

    let total = 0;
    for (const r of eligibleRenters) {
      const status = resolveMealStatus({
        mealDate: targetDate,
        mealType,
        awayDates: awayByRenter.get(r.id) ?? [],
        overrides: overridesByRenter.get(r.id) ?? [],
        monthlyOptOuts: monthlyByRenter.get(r.id) ?? [],
      });
      if (status.optedIn) {
        total += 1;
        buildingTotals.set(r.buildingId, (buildingTotals.get(r.buildingId) ?? 0) + 1);
        const diet = normalizeDietPreference(r.dietPreference);
        dietTotals[diet] += 1;
      }
    }

    meals[mealType] = {
      total,
      byBuilding: activeBuildings.map((b) => ({
        buildingId: b.id,
        buildingName: b.name,
        count: buildingTotals.get(b.id) ?? 0,
      })),
      byDiet: dietTotals,
    };
  }

  return {
    date: targetDate,
    totalActiveRenters: eligibleRenters.length,
    awayCount,
    meals,
  };
}

/**
 * Formats WhatsApp copy text, e.g.:
 * "Dinner, 12 Dec: Total 53 (Building A: 32, Building B: 21)"
 */
export function formatWhatsAppCount(
  mealType: MealType,
  dateStr: string,
  summary: MealCountSummary,
): string {
  const label = MEAL_LABELS[mealType];
  const shortDate = formatShortDate(dateStr);
  if (summary.byBuilding.length === 0) {
    return `${label}, ${shortDate}: Total ${summary.total}`;
  }
  const breakdown = summary.byBuilding
    .map((b) => `${b.buildingName}: ${b.count}`)
    .join(', ');
  return `${label}, ${shortDate}: Total ${summary.total} (${breakdown})`;
}
