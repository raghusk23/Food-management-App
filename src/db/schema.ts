import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('renter'), // 'admin' | 'owner' | 'renter'
  passwordHash: text('password_hash'),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const pgs = pgTable('pgs', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  city: text('city').notNull().default('Bengaluru'),
  ownerUserId: integer('owner_user_id').references(() => users.id),
  inviteToken: text('invite_token').notNull().unique(),
  breakfastCutoffTime: text('breakfast_cutoff_time').notNull().default('21:00'),
  breakfastCutoffPrevDay: boolean('breakfast_cutoff_prev_day').notNull().default(true),
  lunchCutoffTime: text('lunch_cutoff_time').notNull().default('08:00'),
  dinnerCutoffTime: text('dinner_cutoff_time').notNull().default('14:00'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const buildings = pgTable('buildings', {
  id: serial('id').primaryKey(),
  pgId: integer('pg_id')
    .references(() => pgs.id)
    .notNull(),
  name: text('name').notNull(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const renters = pgTable(
  'renters',
  {
    id: serial('id').primaryKey(),
    pgId: integer('pg_id')
      .references(() => pgs.id)
      .notNull(),
    buildingId: integer('building_id')
      .references(() => buildings.id)
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    roomNumber: text('room_number').notNull(),
    dietPreference: text('diet_preference').notNull().default('veg'), // 'veg' | 'non_veg' | 'eggetarian' | 'jain'
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('renters_pg_email_idx').on(table.pgId, table.email)],
);

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  pgId: integer('pg_id')
    .references(() => pgs.id)
    .notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0 = Sun, 1 = Mon ... 6 = Sat
  mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner'
  dishName: text('dish_name').notNull(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mealOverrides = pgTable(
  'meal_overrides',
  {
    id: serial('id').primaryKey(),
    renterId: integer('renter_id')
      .references(() => renters.id)
      .notNull(),
    mealDate: text('meal_date').notNull(), // YYYY-MM-DD in Asia/Kolkata
    mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner'
    optedIn: boolean('opted_in').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('meal_overrides_renter_date_meal_idx').on(
      table.renterId,
      table.mealDate,
      table.mealType,
    ),
  ],
);

export const monthlyOptOuts = pgTable(
  'monthly_opt_outs',
  {
    id: serial('id').primaryKey(),
    renterId: integer('renter_id')
      .references(() => renters.id)
      .notNull(),
    yearMonth: text('year_month').notNull(), // YYYY-MM
    mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner'
    repeatNextMonth: boolean('repeat_next_month').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('monthly_opt_outs_renter_ym_meal_idx').on(
      table.renterId,
      table.yearMonth,
      table.mealType,
    ),
  ],
);

export const awayDates = pgTable('away_dates', {
  id: serial('id').primaryKey(),
  renterId: integer('renter_id')
    .references(() => renters.id)
    .notNull(),
  startDate: text('start_date').notNull(), // YYYY-MM-DD inclusive
  endDate: text('end_date').notNull(), // YYYY-MM-DD inclusive
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const kitchenNotices = pgTable('kitchen_notices', {
  id: serial('id').primaryKey(),
  pgId: integer('pg_id')
    .references(() => pgs.id)
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('general'), // 'special' | 'cutoff' | 'maintenance' | 'general'
  pinned: boolean('pinned').notNull().default(false),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mealFeedback = pgTable(
  'meal_feedback',
  {
    id: serial('id').primaryKey(),
    pgId: integer('pg_id')
      .references(() => pgs.id)
      .notNull(),
    renterId: integer('renter_id')
      .references(() => renters.id)
      .notNull(),
    mealDate: text('meal_date').notNull(),
    mealType: text('meal_type').notNull(), // 'breakfast' | 'lunch' | 'dinner'
    rating: integer('rating').notNull(), // 1..5
    tags: text('tags').notNull().default(''),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('meal_feedback_renter_date_meal_idx').on(
      table.renterId,
      table.mealDate,
      table.mealType,
    ),
  ],
);

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  ownedPgs: many(pgs),
  renterProfiles: many(renters),
}));

export const pgsRelations = relations(pgs, ({ one, many }) => ({
  owner: one(users, {
    fields: [pgs.ownerUserId],
    references: [users.id],
  }),
  buildings: many(buildings),
  renters: many(renters),
  menuItems: many(menuItems),
}));

export const buildingsRelations = relations(buildings, ({ one, many }) => ({
  pg: one(pgs, {
    fields: [buildings.pgId],
    references: [pgs.id],
  }),
  renters: many(renters),
}));

export const rentersRelations = relations(renters, ({ one, many }) => ({
  pg: one(pgs, {
    fields: [renters.pgId],
    references: [pgs.id],
  }),
  building: one(buildings, {
    fields: [renters.buildingId],
    references: [buildings.id],
  }),
  user: one(users, {
    fields: [renters.userId],
    references: [users.id],
  }),
  mealOverrides: many(mealOverrides),
  monthlyOptOuts: many(monthlyOptOuts),
  awayDates: many(awayDates),
}));

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  pg: one(pgs, {
    fields: [menuItems.pgId],
    references: [pgs.id],
  }),
}));

export const mealOverridesRelations = relations(mealOverrides, ({ one }) => ({
  renter: one(renters, {
    fields: [mealOverrides.renterId],
    references: [renters.id],
  }),
}));

export const monthlyOptOutsRelations = relations(monthlyOptOuts, ({ one }) => ({
  renter: one(renters, {
    fields: [monthlyOptOuts.renterId],
    references: [renters.id],
  }),
}));

export const awayDatesRelations = relations(awayDates, ({ one }) => ({
  renter: one(renters, {
    fields: [awayDates.renterId],
    references: [renters.id],
  }),
}));
