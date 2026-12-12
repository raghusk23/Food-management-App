import type {
  CutoffConfig,
  DietPreference,
  MealStatusReason,
  MealType,
  PgDailyCounts,
} from '../lib/mealRules.ts';

export type LoginPortal = 'user' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: 'admin' | 'owner' | 'renter';
  hasPassword?: boolean;
}

export interface WorkspaceContext {
  effectiveRole: 'admin' | 'owner' | 'renter';
  ownerPgId: number | null;
  renterId: number | null;
  renterPgId: number | null;
  renterStatus: string | null;
  previewOptions: {
    pgs: Array<{ id: number; name: string }>;
    renters: Array<{ id: number; name: string; roomNumber: string }>;
  } | null;
}

export interface ISTNowPayload {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  dayOfWeek: number;
  dateStr: string;
  yearMonth: string;
  epochMs: number;
}

export interface AdminPgItem {
  id: number;
  name: string;
  city: string;
  inviteToken: string;
  breakfastCutoffTime: string;
  breakfastCutoffPrevDay: boolean;
  lunchCutoffTime: string;
  dinnerCutoffTime: string;
  archivedAt: string | null;
  owner: {
    id: number;
    name: string;
    email: string;
    phone: string;
  } | null;
  activeBuildings: number;
  activeRenters: number;
  pendingRenters: number;
  todayMeals?: {
    breakfast: number;
    lunch: number;
    dinner: number;
    away: number;
  };
}

export interface AdminAuditLogItem {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: number | null;
  summary: string;
  createdAt: string;
}

export interface AdminOverviewPayload {
  pgs: AdminPgItem[];
  auditLogs: AdminAuditLogItem[];
  summary: {
    totalActivePgs: number;
    totalArchivedPgs: number;
    totalActiveBuildings: number;
    totalActiveRenters: number;
    totalPendingApprovals: number;
    totalMealsToday: number;
  };
  istNow: ISTNowPayload;
}

export interface BuildingItem {
  id: number;
  pgId: number;
  name: string;
  archivedAt: string | null;
}

export interface OwnerRenterItem {
  id: number;
  pgId: number;
  buildingId: number;
  buildingName: string;
  name: string;
  phone: string;
  email: string;
  roomNumber: string;
  dietPreference: DietPreference;
  status: 'pending' | 'approved' | 'rejected';
  archivedAt: string | null;
  createdAt: string;
}

export interface MenuDishItem {
  id: number;
  pgId: number;
  dayOfWeek: number;
  mealType: MealType;
  dishName: string;
  archivedAt: string | null;
}

export type NoticeCategory = 'special' | 'cutoff' | 'maintenance' | 'general';

export interface KitchenNoticeItem {
  id: number;
  pgId: number;
  title: string;
  message: string;
  category: NoticeCategory;
  pinned: boolean;
  archivedAt: string | null;
  createdAt: string;
}

export interface DailyForecastPoint {
  date: string;
  dayOfWeek: number;
  totalActiveRenters: number;
  awayCount: number;
  breakfast: number;
  lunch: number;
  dinner: number;
}

export interface OwnerFeedbackSummary {
  averageRating: number | null;
  totalResponses: number;
  byMeal: Record<MealType, { average: number | null; count: number }>;
  topTags: Array<{ tag: string; count: number }>;
  recentComments: Array<{
    mealType: MealType;
    mealDate: string;
    rating: number;
    tags: string[];
    comment: string;
    createdAt: string;
  }>;
}

export interface OwnerOverviewData {
  pg: {
    id: number;
    name: string;
    city: string;
    inviteToken: string;
    cutoffs: CutoffConfig;
  };
  counts: PgDailyCounts;
  forecast7d: DailyForecastPoint[];
  buildings: BuildingItem[];
  renters: OwnerRenterItem[];
  menuItems: MenuDishItem[];
  notices: KitchenNoticeItem[];
  feedbackSummary: OwnerFeedbackSummary;
  istNow: ISTNowPayload;
}

export interface RenterMealFeedback {
  rating: number;
  tags: string[];
  comment: string;
}

export interface RenterMealCard {
  mealType: MealType;
  optedIn: boolean;
  reason: MealStatusReason;
  locked: boolean;
  dishes: string[];
  myFeedback: RenterMealFeedback | null;
}

export interface MonthlyOptOutRecord {
  id: number;
  renterId: number;
  yearMonth: string;
  mealType: MealType;
  repeatNextMonth: boolean;
}

export interface AwayDateRecord {
  id: number;
  renterId: number;
  startDate: string;
  endDate: string;
}

export interface RenterDashboardData {
  renter: {
    id: number;
    pgId: number;
    buildingId: number;
    buildingName: string;
    name: string;
    phone: string;
    email: string;
    roomNumber: string;
    dietPreference: DietPreference;
    status: string;
    archivedAt: string | null;
  };
  pg: {
    id: number;
    name: string;
    city: string;
    cutoffs: CutoffConfig;
  };
  date: string;
  serverNowIst: ISTNowPayload;
  meals: RenterMealCard[];
  weeklyMenu: MenuDishItem[];
  notices: KitchenNoticeItem[];
  monthlyOptOuts: MonthlyOptOutRecord[];
  awayDates: AwayDateRecord[];
  impactStats: {
    optedOutMealsThisMonth: number;
    estimatedFoodSavedKg: number;
  };
}
