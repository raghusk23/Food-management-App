import { describe, expect, it } from 'vitest';
import {
  computePgMealCounts,
  DEFAULT_CUTOFFS,
  formatWhatsAppCount,
  getCutoffCountdown,
  isMealLocked,
  resolveMealStatus,
  type AwayRange,
  type MealOverrideInput,
  type MonthlyOptOutInput,
} from '../mealRules.ts';

describe('Priority Rule (Away > Single-day > Monthly > Default)', () => {
  it('defaults to opted in when no rules apply', () => {
    const res = resolveMealStatus({
      mealDate: '2026-12-12',
      mealType: 'dinner',
      awayDates: [],
      overrides: [],
      monthlyOptOuts: [],
    });
    expect(res).toEqual({ optedIn: true, reason: 'default' });
  });

  it('opts out via monthly opt-out and supports repeatNextMonth across year boundary', () => {
    const monthly: MonthlyOptOutInput[] = [
      { yearMonth: '2026-12', mealType: 'breakfast', repeatNextMonth: true },
      { yearMonth: '2026-12', mealType: 'lunch', repeatNextMonth: false },
    ];

    expect(
      resolveMealStatus({
        mealDate: '2026-12-15',
        mealType: 'breakfast',
        awayDates: [],
        overrides: [],
        monthlyOptOuts: monthly,
      }),
    ).toEqual({ optedIn: false, reason: 'monthly_opt_out' });

    // Carried over into Jan 2027 because repeatNextMonth = true
    expect(
      resolveMealStatus({
        mealDate: '2027-01-05',
        mealType: 'breakfast',
        awayDates: [],
        overrides: [],
        monthlyOptOuts: monthly,
      }),
    ).toEqual({ optedIn: false, reason: 'monthly_repeat' });

    // Lunch did NOT repeat into Jan 2027
    expect(
      resolveMealStatus({
        mealDate: '2027-01-05',
        mealType: 'lunch',
        awayDates: [],
        overrides: [],
        monthlyOptOuts: monthly,
      }),
    ).toEqual({ optedIn: true, reason: 'default' });
  });

  it('allows single-day opt-in to override a monthly opt-out', () => {
    const monthly: MonthlyOptOutInput[] = [
      { yearMonth: '2026-12', mealType: 'breakfast', repeatNextMonth: false },
    ];
    const overrides: MealOverrideInput[] = [
      { mealDate: '2026-12-12', mealType: 'breakfast', optedIn: true },
    ];

    const res = resolveMealStatus({
      mealDate: '2026-12-12',
      mealType: 'breakfast',
      awayDates: [],
      overrides,
      monthlyOptOuts: monthly,
    });
    expect(res).toEqual({ optedIn: true, reason: 'single_day_in' });
  });

  it('gives away dates highest priority over single-day opt-in and monthly rules', () => {
    const awayDates: AwayRange[] = [{ startDate: '2026-12-10', endDate: '2026-12-14' }];
    const overrides: MealOverrideInput[] = [
      { mealDate: '2026-12-12', mealType: 'dinner', optedIn: true },
    ];

    const res = resolveMealStatus({
      mealDate: '2026-12-12',
      mealType: 'dinner',
      awayDates,
      overrides,
      monthlyOptOuts: [],
    });
    expect(res).toEqual({ optedIn: false, reason: 'away' });
  });
});

describe('IST Cut-off Locking (Asia/Kolkata)', () => {
  it('locks breakfast at 9:00 PM IST on the previous day', () => {
    // 2026-12-11 20:59:00 IST == 2026-12-11T15:29:00Z
    const oneMinBefore = new Date('2026-12-11T15:29:00.000Z');
    // 2026-12-11 21:00:00 IST == 2026-12-11T15:30:00Z
    const exactCutoff = new Date('2026-12-11T15:30:00.000Z');

    expect(isMealLocked('2026-12-12', 'breakfast', DEFAULT_CUTOFFS, oneMinBefore)).toBe(false);
    expect(isMealLocked('2026-12-12', 'breakfast', DEFAULT_CUTOFFS, exactCutoff)).toBe(true);
  });

  it('locks lunch at 8:00 AM IST on the same day', () => {
    // 2026-12-12 07:59:00 IST == 2026-12-12T02:29:00Z
    const before = new Date('2026-12-12T02:29:00.000Z');
    // 2026-12-12 08:00:00 IST == 2026-12-12T02:30:00Z
    const atCutoff = new Date('2026-12-12T02:30:00.000Z');

    expect(isMealLocked('2026-12-12', 'lunch', DEFAULT_CUTOFFS, before)).toBe(false);
    expect(isMealLocked('2026-12-12', 'lunch', DEFAULT_CUTOFFS, atCutoff)).toBe(true);
  });

  it('locks dinner at 2:00 PM IST on the same day', () => {
    // 2026-12-12 13:59:00 IST == 2026-12-12T08:29:00Z
    const before = new Date('2026-12-12T08:29:00.000Z');
    // 2026-12-12 14:00:00 IST == 2026-12-12T08:30:00Z
    const atCutoff = new Date('2026-12-12T08:30:00.000Z');

    expect(isMealLocked('2026-12-12', 'dinner', DEFAULT_CUTOFFS, before)).toBe(false);
    expect(isMealLocked('2026-12-12', 'dinner', DEFAULT_CUTOFFS, atCutoff)).toBe(true);
  });
});

describe('Headcounts Aggregation, Archiving & WhatsApp Format', () => {
  it('computes accurate building-wise totals, away count, and preserves archived history', () => {
    const buildings = [
      { id: 1, name: 'Building A', archivedAt: null },
      { id: 2, name: 'Building B', archivedAt: null },
    ];
    const renters = [
      { id: 1, buildingId: 1, status: 'approved', archivedAt: null },
      { id: 2, buildingId: 1, status: 'approved', archivedAt: null },
      { id: 3, buildingId: 1, status: 'approved', archivedAt: '2026-12-15T06:00:00.000Z' }, // archived AFTER Dec 12
      { id: 4, buildingId: 2, status: 'approved', archivedAt: null },
      { id: 5, buildingId: 2, status: 'approved', archivedAt: null },
      { id: 6, buildingId: 2, status: 'pending', archivedAt: null }, // excluded
    ];

    const awayByRenter = new Map<number, AwayRange[]>([
      [4, [{ startDate: '2026-12-12', endDate: '2026-12-14' }]],
    ]);
    const monthlyByRenter = new Map<number, MonthlyOptOutInput[]>([
      [1, [{ yearMonth: '2026-12', mealType: 'breakfast', repeatNextMonth: false }]],
    ]);
    const overridesByRenter = new Map<number, MealOverrideInput[]>([
      // Renter 1 opts BACK IN for breakfast on Dec 12 (overrides monthly)
      [1, [{ mealDate: '2026-12-12', mealType: 'breakfast', optedIn: true }]],
      // Renter 2 skips dinner on Dec 12
      [2, [{ mealDate: '2026-12-12', mealType: 'dinner', optedIn: false }]],
    ]);

    const dec12 = computePgMealCounts({
      targetDate: '2026-12-12',
      buildings,
      renters,
      awayByRenter,
      overridesByRenter,
      monthlyByRenter,
    });

    // On Dec 12, renters 1,2,3 (Bldg A) and 4,5 (Bldg B) are active = 5 renters, 1 away (renter 4)
    expect(dec12.totalActiveRenters).toBe(5);
    expect(dec12.awayCount).toBe(1);
    // Breakfast: Bldg A = 3 (R1 opted back in, R2, R3), Bldg B = 1 (R5; R4 away) => total 4
    expect(dec12.meals.breakfast.total).toBe(4);
    expect(dec12.meals.breakfast.byBuilding).toEqual([
      { buildingId: 1, buildingName: 'Building A', count: 3 },
      { buildingId: 2, buildingName: 'Building B', count: 1 },
    ]);
    // Dinner: Bldg A = 2 (R1, R3; R2 opted out), Bldg B = 1 (R5; R4 away) => total 3
    expect(dec12.meals.dinner.total).toBe(3);

    // On Dec 16, Renter 3 was archived on Dec 15, so only 4 active renters remain
    const dec16 = computePgMealCounts({
      targetDate: '2026-12-16',
      buildings,
      renters,
      awayByRenter,
      overridesByRenter,
      monthlyByRenter,
    });
    expect(dec16.totalActiveRenters).toBe(4);
  });

  it('formats WhatsApp count string in the exact required format', () => {
    const formatted = formatWhatsAppCount('dinner', '2026-12-12', {
      total: 53,
      byBuilding: [
        { buildingId: 1, buildingName: 'Building A', count: 32 },
        { buildingId: 2, buildingName: 'Building B', count: 21 },
      ],
    });
    expect(formatted).toBe('Dinner, 12 Dec: Total 53 (Building A: 32, Building B: 21)');
  });

  it('aggregates dietary preference counts without exposing renter identities and computes IST countdowns', () => {
    const buildings = [{ id: 1, name: 'Building A', archivedAt: null }];
    const renters = [
      { id: 1, buildingId: 1, status: 'approved', archivedAt: null, dietPreference: 'veg' },
      { id: 2, buildingId: 1, status: 'approved', archivedAt: null, dietPreference: 'non_veg' },
      { id: 3, buildingId: 1, status: 'approved', archivedAt: null, dietPreference: 'jain' },
      { id: 4, buildingId: 1, status: 'approved', archivedAt: null, dietPreference: 'eggetarian' },
    ];
    const counts = computePgMealCounts({
      targetDate: '2026-12-12',
      buildings,
      renters,
      awayByRenter: new Map(),
      overridesByRenter: new Map(),
      monthlyByRenter: new Map(),
    });
    expect(counts.meals.lunch.byDiet).toEqual({
      veg: 1,
      non_veg: 1,
      eggetarian: 1,
      jain: 1,
    });

    // 45 minutes before 2:00 PM IST dinner cut-off => urgent countdown
    const beforeDinner = new Date('2026-12-12T07:45:00.000Z'); // 1:15 PM IST
    const countdown = getCutoffCountdown('2026-12-12', 'dinner', DEFAULT_CUTOFFS, beforeDinner);
    expect(countdown.locked).toBe(false);
    expect(countdown.urgent).toBe(true);
    expect(countdown.label).toBe('Closes in 45m');
  });
});
