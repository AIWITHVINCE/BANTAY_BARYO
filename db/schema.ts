import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { Budget, Concern, Project } from "../netlify/server/domain.ts";

export const projects = pgTable("projects", {
  id: text().primaryKey(),
  data: jsonb().$type<Project>().notNull(),
});

export const budgets = pgTable("budgets", {
  id: text().primaryKey(),
  data: jsonb().$type<Budget>().notNull(),
});

export const concerns = pgTable("concerns", {
  id: text().primaryKey(),
  queueOrder: integer("queue_order").generatedAlwaysAsIdentity().notNull(),
  data: jsonb().$type<Concern>().notNull(),
});

export const activity = pgTable("activity", {
  id: integer().generatedAlwaysAsIdentity().primaryKey(),
  admin: text().notNull(),
  action: text().notNull(),
  target: text().notNull(),
  timestamp: timestamp({ withTimezone: true, mode: "string" }).defaultNow().notNull(),
});
