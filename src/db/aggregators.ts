import {
  addDaysToDateStr,
  computePgMealCounts,
  getDayOfWeekFromDateStr,
  MEAL_TYPES,
  resolveMealStatus,
  type AwayRange,
  type CountableBuilding,
  type CountableRenter,
  type MealOverrideInput,
  type MealType,
  type MonthlyOptOutInput,
} from '../lib/mealRules.ts';
import type { DailyForecastPoint, OwnerFeedbackSummary } from '../types/app.ts';

export function buildWeekForecastFromMaps(params: {
  startDate: string;
  days?: number;
  buildings: CountableBuilding[];
  renters: CountableRenter[];
  awayByRenter: Map<number, AwayRange[]>;
  overridesByDateAndRenter: Map<string, Map<number, MealOverrideInput[]>>;
  monthlyByRenter: Map<number, MonthlyOptOutInput[]>;
}): DailyForecastPoint[] {
  const days = params.days ?? 7;
  const result: DailyForecastPoint[] = [];

  for (let i = 0; i < days; i += 1) {
    const date = addDaysToDateStr(params.startDate, i);
    const counts = computePgMealCounts({
      targetDate: date,
      buildings: params.buildings,
      renters: params.renters,
      awayByRenter: params.awayByRenter,
      overridesByRenter: params.overridesByDateAndRenter.get(date) ?? new Map(),
      monthlyByRenter: params.monthlyByRenter,
    });
    result.push({
      date,
      dayOfWeek: getDayOfWeekFromDateStr(date),
      totalActiveRenters: counts.totalActiveRenters,
      awayCount: counts.awayCount,
      breakfast: counts.meals.breakfast.total,
      lunch: counts.meals.lunch.total,
      dinner: counts.meals.dinner.total,
    });
  }
  return result;
}

/**
 * Computes anonymized meal quality metrics for a PG owner.
 * Deliberately strips renterId and never exposes who rated or commented.
 */
export function aggregateFeedbackSummary(
  rows: Array<{
    mealDate: string;
    mealType: string;
    rating: number;
    tags: string;
    comment: string;
    createdAt: Date | string;
  }>,
): OwnerFeedbackSummary {
  const byMeal = {} as Record<MealType, { average: number | null; count: number }>;
  const tagCounts = new Map<string, number>();

  for (const m of MEAL_TYPES) {
    const sub = rows.filter((r) => r.mealType === m);
    if (sub.length === 0) {
      byMeal[m] = { average: null, count: 0 };
    } else {
      const avg = sub.reduce((acc, item) => acc + item.rating, 0) / sub.length;
      byMeal[m] = { average: Number(avg.toFixed(1)), count: sub.length };
    }
  }

  for (const r of rows) {
    const parts = r.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const tag of parts) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  const totalResponses = rows.length;
  const averageRating =
    totalResponses > 0
      ? Number((rows.reduce((acc, r) => acc + r.rating, 0) / totalResponses).toFixed(1))
      : null;

  const topTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const recentComments = [...rows]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8)
    .map((r) => ({
      mealType: r.mealType as MealType,
      mealDate: r.mealDate,
      rating: r.rating,
      tags: r.tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      comment: r.comment,
      createdAt:
        typeof r.createdAt === 'string' ? r.createdAt : r.createdAt.toISOString(),
    }));

  return {
    averageRating,
    totalResponses,
    byMeal,
    topTags,
    recentComments,
  };
}

/**
 * Counts how many meals a renter opted out of in the given month up to targetDate.
 */
export function computeMonthlyOptOutImpact(params: {
  yearMonth: string;
  upToDate: string;
  awayDates: AwayRange[];
  overrides: MealOverrideInput[];
  monthlyOptOuts: MonthlyOptOutInput[];
}) {
  const [y, m] = params.yearMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let optedOutCount = 0;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const ds = `${params.yearMonth}-${String(d).padStart(2, '0')}`;
    if (ds > params.upToDate) break;
    for (const mealType of MEAL_TYPES) {
      const status = resolveMealStatus({
        mealDate: ds,
        mealType,
        awayDates: params.awayDates,
        overrides: params.overrides,
        monthlyOptOuts: params.monthlyOptOuts,
      });
      if (!status.optedIn) {
        optedOutCount += 1;
      }
    }
  }

  return {
    optedOutMealsThisMonth: optedOutCount,
    estimatedFoodSavedKg: Number((optedOutCount * 0.35).toFixed(1)),
  };
}
