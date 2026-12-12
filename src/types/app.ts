import type {
  CutoffConfig,
  MealStatusReason,
  MealType,
  PgDailyCounts,
} from '../lib/mealRules.ts';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: 'admin' | 'owner' | 'renter';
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

export interface OwnerOverviewData {
  pg: {
    id: number;
    name: string;
    city: string;
    inviteToken: string;
    cutoffs: CutoffConfig;
  };
  counts: PgDailyCounts;
  buildings: BuildingItem[];
  renters: OwnerRenterItem[];
  menuItems: MenuDishItem[];
  istNow: ISTNowPayload;
}

export interface RenterMealCard {
  mealType: MealType;
  optedIn: boolean;
  reason: MealStatusReason;
  locked: boolean;
  dishes: string[];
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
  monthlyOptOuts: MonthlyOptOutRecord[];
  awayDates: AwayDateRecord[];
}
