import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Clock,
  Leaf,
  Lock,
  Plane,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  addDaysToDateStr,
  DAY_NAMES,
  DIET_LABELS,
  DIET_PREFERENCES,
  formatCutoffLabel,
  formatShortDate,
  getCutoffCountdown,
  getDayOfWeekFromDateStr,
  getISTParts,
  getNextYearMonth,
  MEAL_LABELS,
  MEAL_TYPES,
  resolveMealStatus,
  SHORT_DAY_NAMES,
  SHORT_MONTH_NAMES,
  type DietPreference,
  type MealStatusReason,
  type MealType,
} from '../lib/mealRules.ts';
import type { NoticeCategory, RenterDashboardData } from '../types/app.ts';

export type RenterTab = 'today' | 'monthly' | 'away';

interface RenterDashboardProps {
  activeTab: RenterTab;
  onTabChange: (tab: RenterTab) => void;
}

const REASON_COPY: Record<MealStatusReason, string> = {
  away: 'Paused by away dates',
  single_day_in: 'Single-day opt-in',
  single_day_out: 'Single-day opt-out',
  monthly_opt_out: 'Monthly opt-out',
  monthly_repeat: 'Repeated monthly opt-out',
  default: 'Default (opted in)',
};

const FEEDBACK_TAGS = ['Fresh & Hot', 'Great Taste', 'Balanced Spice', 'Too Spicy', 'Less Salt', 'Good Portion'];

const NOTICE_STYLES: Record<NoticeCategory, string> = {
  special: 'border-amber-200 bg-amber-50/80 text-amber-950',
  cutoff: 'border-emerald-200 bg-emerald-50/80 text-emerald-950',
  maintenance: 'border-rose-200 bg-rose-50/80 text-rose-950',
  general: 'border-slate-200 bg-white text-slate-900',
};

function formatYearMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${SHORT_MONTH_NAMES[m - 1]} ${y}`;
}

export const RenterDashboard: React.FC<RenterDashboardProps> = ({ activeTab, onTabChange }) => {
  const istNow = useMemo(() => getISTParts(), []);
  const [selectedDate, setSelectedDate] = useState(istNow.dateStr);
  const [selectedMonth, setSelectedMonth] = useState(istNow.yearMonth);
  const [data, setData] = useState<RenterDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tickNow, setTickNow] = useState(() => new Date());

  const [awayStart, setAwayStart] = useState(addDaysToDateStr(istNow.dateStr, 1));
  const [awayEnd, setAwayEnd] = useState(addDaysToDateStr(istNow.dateStr, 3));
  const [showWeeklyMenu, setShowWeeklyMenu] = useState(false);

  // Meal rating state
  const [ratingMeal, setRatingMeal] = useState<MealType | null>(null);
  const [fbRating, setFbRating] = useState(5);
  const [fbTags, setFbTags] = useState<string[]>([]);
  const [fbComment, setFbComment] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setTickNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadDashboard = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/renter/dashboard?date=${encodeURIComponent(targetDate)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load meal schedule.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load meal schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(selectedDate);
  }, [selectedDate, loadDashboard]);

  const dateStrip = useMemo(() => {
    return [0, 1, 2, 3, 4, 5, 6].map((delta) => {
      const ds = addDaysToDateStr(istNow.dateStr, delta);
      const dow = getDayOfWeekFromDateStr(ds);
      const dayNum = Number(ds.slice(8, 10));
      return {
        dateStr: ds,
        shortDay: SHORT_DAY_NAMES[dow],
        dayNum,
        isToday: delta === 0,
      };
    });
  }, [istNow.dateStr]);

  const monthChoices = useMemo(() => {
    const m1 = istNow.yearMonth;
    const m2 = getNextYearMonth(m1);
    return [m1, m2];
  }, [istNow.yearMonth]);

  const monthCalendarDays = useMemo(() => {
    if (!data) return [];
    const [y, m] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<{
      dateStr: string;
      dayNum: number;
      statuses: Record<MealType, { optedIn: boolean; isAway: boolean }>;
    }> = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
      const ds = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      const statuses = {} as Record<MealType, { optedIn: boolean; isAway: boolean }>;
      for (const mealType of MEAL_TYPES) {
        const res = resolveMealStatus({
          mealDate: ds,
          mealType,
          awayDates: data.awayDates,
          overrides: [],
          monthlyOptOuts: data.monthlyOptOuts,
        });
        statuses[mealType] = { optedIn: res.optedIn, isAway: res.reason === 'away' };
      }
      cells.push({ dateStr: ds, dayNum: d, statuses });
    }
    return cells;
  }, [data, selectedMonth]);

  const handleToggleSingleMeal = async (mealType: MealType, nextOptedIn: boolean) => {
    setSavingKey(`meal-${mealType}`);
    setError(null);
    try {
      const res = await authFetch('/api/renter/meal-override', {
        method: 'PUT',
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType,
          optedIn: nextOptedIn,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update meal status.');
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update meal status.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleDietChange = async (dietPreference: DietPreference) => {
    setSavingKey('diet');
    setError(null);
    try {
      const res = await authFetch('/api/renter/profile', {
        method: 'PATCH',
        body: JSON.stringify({ dietPreference }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update diet preference.');
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update diet preference.');
    } finally {
      setSavingKey(null);
    }
  };

  const openFeedbackForm = (mealType: MealType) => {
    const existing = data?.meals.find((m) => m.mealType === mealType)?.myFeedback;
    setRatingMeal(mealType);
    setFbRating(existing?.rating ?? 5);
    setFbTags(existing?.tags ?? []);
    setFbComment(existing?.comment ?? '');
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingMeal) return;
    setSavingKey(`fb-${ratingMeal}`);
    setError(null);
    try {
      const res = await authFetch('/api/renter/feedback', {
        method: 'PUT',
        body: JSON.stringify({
          mealDate: selectedDate,
          mealType: ratingMeal,
          rating: fbRating,
          tags: fbTags,
          comment: fbComment,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit meal rating.');
      setRatingMeal(null);
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit meal rating.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleMonthlyChange = async (
    mealType: MealType,
    optedOut: boolean,
    repeatNextMonth: boolean,
  ) => {
    setSavingKey(`monthly-${mealType}`);
    setError(null);
    try {
      const res = await authFetch('/api/renter/monthly-opt-out', {
        method: 'PUT',
        body: JSON.stringify({
          yearMonth: selectedMonth,
          mealType,
          optedOut,
          repeatNextMonth,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save monthly preference.');
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save monthly preference.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleAddAway = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey('away-add');
    setError(null);
    try {
      const res = await authFetch('/api/renter/away-dates', {
        method: 'POST',
        body: JSON.stringify({ startDate: awayStart, endDate: awayEnd }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not lock away dates.');
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not lock away dates.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleRemoveAway = async (awayId: number) => {
    setSavingKey(`away-del-${awayId}`);
    setError(null);
    try {
      const res = await authFetch(`/api/renter/away-dates/${awayId}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not remove away range.');
      await loadDashboard(selectedDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove away range.');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-52 rounded-xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
        <p className="text-base font-bold text-slate-900">Renter account pending setup</p>
        <p className="mt-1 text-sm text-slate-600">
          {error || 'Register using your PG owner invite link and wait for owner approval.'}
        </p>
      </div>
    );
  }

  const selectedDow = getDayOfWeekFromDateStr(data.date);

  return (
    <div className="space-y-6 pb-24 lg:pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {data.renter.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {data.pg.name} · {data.renter.buildingName} · Room {data.renter.roomNumber}
          </p>
        </div>

        {/* Desktop Tabs */}
        <div className="hidden lg:flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'today' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Today &amp; Menu
          </button>
          <button
            type="button"
            onClick={() => onTabChange('monthly')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Opt-Out
          </button>
          <button
            type="button"
            onClick={() => onTabChange('away')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'away' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Away Dates ({data.awayDates.length})
          </button>
        </div>
      </div>

      {/* Kitchen Noticeboard Banner */}
      {data.notices && data.notices.length > 0 && (
        <div className="space-y-2">
          {data.notices.slice(0, 2).map((notice) => (
            <div
              key={notice.id}
              className={`rounded-2xl border px-4 py-3 flex items-start gap-3 ${
                NOTICE_STYLES[notice.category] ?? NOTICE_STYLES.general
              }`}
            >
              <Bell className="h-4 w-4 shrink-0 mt-0.5 opacity-80" />
              <div className="min-w-0">
                <p className="text-xs font-bold">{notice.title}</p>
                <p className="text-xs opacity-85 mt-0.5">{notice.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Zero-Waste Impact + Diet Preference Strip */}
      <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 text-xs">
          <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Leaf className="h-4 w-4 text-emerald-600" />
          </div>
          <div>
            <p className="font-bold text-slate-900">
              {data.impactStats?.optedOutMealsThisMonth ?? 0} meals skipped this month
              <span className="ml-1.5 font-normal text-emerald-700">
                · ~{data.impactStats?.estimatedFoodSavedKg ?? 0} kg food waste prevented
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              Your skips stay private to you and help the kitchen cook accurately (no refund/credit).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="diet-pref" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
            Diet:
          </label>
          <select
            id="diet-pref"
            disabled={savingKey === 'diet'}
            value={data.renter.dietPreference ?? 'veg'}
            onChange={(e) => handleDietChange(e.target.value as DietPreference)}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            {DIET_PREFERENCES.map((d) => (
              <option key={d} value={d}>
                {DIET_LABELS[d]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* ==================== TAB 1: TODAY & MENU ==================== */}
      {activeTab === 'today' && (
        <div className="space-y-5">
          {/* Date Scroller + Weekly Menu Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {dateStrip.map((d) => {
                const active = d.dateStr === selectedDate;
                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(d.dateStr)}
                    className={`flex flex-col items-center justify-center min-w-[58px] min-h-[54px] rounded-xl px-2.5 py-1.5 transition-colors shrink-0 cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`text-[11px] font-medium ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {d.isToday ? 'Today' : d.shortDay}
                    </span>
                    <span className="text-sm font-bold font-mono tabular-nums">{d.dayNum}</span>
                  </button>
                );
              })}
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                aria-label="Pick meal date"
                className="min-h-[54px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 shrink-0"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowWeeklyMenu(true)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-emerald-600" />
              Full 7-Day Menu
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Showing {DAY_NAMES[selectedDow]}, {formatShortDate(data.date)} · All meals are opted in by default · Skipping meals gives no refund or credit.
          </p>

          {/* 3 Meal Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.meals.map((meal) => {
              const isBusy = savingKey === `meal-${meal.mealType}`;
              const isAwayLocked = meal.reason === 'away';
              const countdown = getCutoffCountdown(data.date, meal.mealType, data.pg.cutoffs, tickNow);
              const locked = meal.locked || countdown.locked;
              const disabled = locked || isAwayLocked || isBusy;

              return (
                <article
                  key={meal.mealType}
                  className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          {MEAL_LABELS[meal.mealType]}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {REASON_COPY[meal.reason]}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          meal.optedIn
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {meal.optedIn ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {meal.optedIn ? 'Opted in' : 'Opted out'}
                      </span>
                    </div>

                    {/* Menu Dishes */}
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <p className="text-xs font-semibold text-slate-500">On the menu</p>
                      {meal.dishes.length > 0 ? (
                        <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">
                          {meal.dishes.join(' · ')}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-400">Menu not updated yet.</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          locked
                            ? 'text-slate-500'
                            : countdown.urgent
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                        }`}
                      >
                        {locked ? (
                          <>
                            <Lock className="h-3.5 w-3.5 text-slate-400" />
                            <span>Locked ({formatCutoffLabel(meal.mealType, data.pg.cutoffs)})</span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            <span>{countdown.label} IST</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={() => openFeedbackForm(meal.mealType)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-amber-700 cursor-pointer"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            meal.myFeedback ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                          }`}
                        />
                        {meal.myFeedback ? `${meal.myFeedback.rating}★ Rated` : 'Rate'}
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleToggleSingleMeal(meal.mealType, !meal.optedIn)}
                      className={`w-full min-h-[46px] rounded-xl px-4 text-sm font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                        meal.optedIn
                          ? 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {isBusy
                        ? 'Updating...'
                        : isAwayLocked
                          ? 'Paused by Away Dates'
                          : locked
                            ? 'Locked (Cut-off Passed)'
                            : meal.optedIn
                              ? `Opt out of ${MEAL_LABELS[meal.mealType]}`
                              : `Opt back into ${MEAL_LABELS[meal.mealType]}`}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: MONTHLY OPT-OUT ==================== */}
      {activeTab === 'monthly' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Monthly Meal Opt-Out</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Skip a recurring meal for the whole month. You can still opt back in for a single day before its cut-off. No refund or credit applies.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
              {monthChoices.map((ym) => (
                <button
                  key={ym}
                  type="button"
                  onClick={() => setSelectedMonth(ym)}
                  className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    selectedMonth === ym
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {formatYearMonthLabel(ym)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {MEAL_TYPES.map((mealType) => {
              const record = data.monthlyOptOuts.find(
                (m) => m.yearMonth === selectedMonth && m.mealType === mealType,
              );
              const isOptedOut = !!record;
              const repeatNext = record?.repeatNextMonth ?? false;
              const isBusy = savingKey === `monthly-${mealType}`;

              return (
                <article
                  key={mealType}
                  className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900">
                        {MEAL_LABELS[mealType]}
                      </h3>
                      <span
                        className={`text-xs font-semibold ${
                          isOptedOut ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {isOptedOut ? 'Opted out' : 'Opted in'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      For all days in {formatYearMonthLabel(selectedMonth)}.
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleMonthlyChange(mealType, !isOptedOut, repeatNext)}
                      className={`w-full min-h-[44px] rounded-xl px-4 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
                        isOptedOut
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      {isBusy
                        ? 'Saving...'
                        : isOptedOut
                          ? `Resume ${MEAL_LABELS[mealType]}`
                          : `Opt out for ${formatYearMonthLabel(selectedMonth)}`}
                    </button>

                    {isOptedOut && (
                      <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={repeatNext}
                          disabled={isBusy}
                          onChange={(e) =>
                            handleMonthlyChange(mealType, true, e.target.checked)
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                        />
                        Repeat opt-out in {formatYearMonthLabel(getNextYearMonth(selectedMonth))}
                      </label>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Month Calendar Rule Preview */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {formatYearMonthLabel(selectedMonth)} Meal Status Preview
                </h3>
                <p className="text-xs text-slate-500">
                  Dots represent Breakfast · Lunch · Dinner. Tap any day to inspect or override.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Eating
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-400" /> Monthly skip
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-400" /> Away
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCalendarDays.map((cell) => (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.dateStr);
                    onTabChange('today');
                  }}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-slate-100 p-2 flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <span className="text-xs font-mono font-bold text-slate-800">{cell.dayNum}</span>
                  <div className="flex items-center gap-1">
                    {MEAL_TYPES.map((m) => {
                      const st = cell.statuses[m];
                      return (
                        <span
                          key={m}
                          className={`h-2 w-2 rounded-full ${
                            st.isAway
                              ? 'bg-amber-400'
                              : st.optedIn
                                ? 'bg-emerald-500'
                                : 'bg-rose-400'
                          }`}
                        />
                      );
                    })}
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 3: AWAY DATES ==================== */}
      {activeTab === 'away' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddAway}
            className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">Lock Away Dates</h2>
              <p className="mt-1 text-xs text-slate-600">
                Traveling home or out of station? Locking away dates automatically pauses Breakfast, Lunch, and Dinner for the entire range.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">From Date</label>
                <input
                  type="date"
                  required
                  min={istNow.dateStr}
                  value={awayStart}
                  onChange={(e) => {
                    setAwayStart(e.target.value);
                    if (e.target.value > awayEnd) setAwayEnd(e.target.value);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">To Date</label>
                <input
                  type="date"
                  required
                  min={awayStart}
                  value={awayEnd}
                  onChange={(e) => setAwayEnd(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingKey === 'away-add'}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Plane className="h-4 w-4" />
              {savingKey === 'away-add' ? 'Locking...' : 'Lock Away Dates'}
            </button>
          </form>

          <section className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xs">
            <div>
              <h2 className="text-base font-bold text-slate-900">Your Away Ranges</h2>
              <p className="text-xs text-slate-500">
                Your PG owner only sees the total number of people away—never your name or dates.
              </p>
            </div>

            {data.awayDates.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No away dates locked yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.awayDates.map((range) => {
                  const isPast = range.endDate < istNow.dateStr;
                  return (
                    <li
                      key={range.id}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold font-mono text-slate-900">
                          {formatShortDate(range.startDate)} → {formatShortDate(range.endDate)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {range.startDate} to {range.endDate} · All meals paused
                          {isPast ? ' · Completed' : ''}
                        </p>
                      </div>
                      {!isPast && (
                        <button
                          type="button"
                          disabled={savingKey === `away-del-${range.id}`}
                          onClick={() => handleRemoveAway(range.id)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Remove away range"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Full 7-Day Menu Modal */}
      {showWeeklyMenu && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{data.pg.name} — Weekly Menu</h2>
                <p className="text-xs text-slate-500">Shared menu across all buildings</p>
              </div>
              <button
                type="button"
                onClick={() => setShowWeeklyMenu(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
                <div key={dow} className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-2 text-xs font-bold text-slate-900">
                    {DAY_NAMES[dow]}
                  </div>
                  <div className="sm:col-span-10 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600">
                    {MEAL_TYPES.map((m) => {
                      const items = (data.weeklyMenu ?? [])
                        .filter((i) => i.dayOfWeek === dow && i.mealType === m)
                        .map((i) => i.dishName);
                      return (
                        <div key={m} className="rounded-lg bg-slate-50 p-2">
                          <p className="font-semibold text-slate-800">{MEAL_LABELS[m]}</p>
                          <p className="mt-0.5">{items.length ? items.join(', ') : '—'}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Anonymous Meal Rating Modal */}
      {ratingMeal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleFeedbackSubmit}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Rate {MEAL_LABELS[ratingMeal]} ({formatShortDate(selectedDate)})
                </h2>
                <p className="text-xs text-slate-500">
                  100% anonymous — your name &amp; room are never shared with the owner.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRatingMeal(null)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 py-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setFbRating(star)}
                  className="p-1.5 rounded-lg hover:bg-amber-50 cursor-pointer"
                  aria-label={`${star} stars`}
                >
                  <Star
                    className={`h-8 w-8 ${
                      star <= fbRating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FEEDBACK_TAGS.map((tag) => {
                const active = fbTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setFbTags((prev) =>
                        active ? prev.filter((t) => t !== tag) : prev.length < 4 ? [...prev, tag] : prev,
                      )
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            <textarea
              rows={2}
              maxLength={240}
              value={fbComment}
              onChange={(e) => setFbComment(e.target.value)}
              placeholder="Optional kitchen feedback (e.g., great sambar, chapatis a bit dry)..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRatingMeal(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingKey === `fb-${ratingMeal}`}
                className="min-h-[42px] rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {savingKey === `fb-${ratingMeal}` ? 'Submitting...' : 'Submit Anonymously'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Renter navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'today' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <UtensilsCrossed className="h-5 w-5" />
            <span>Today</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('monthly')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'monthly' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <CalendarOff className="h-5 w-5" />
            <span>Monthly</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('away')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
              activeTab === 'away' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <CalendarDays className="h-5 w-5" />
            <span>Away</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
