import { getDatabase } from "@netlify/database";
import { asc, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/netlify-db";
import seed from "../backend/data/seed/state.json" with { type: "json" };
import { budgetInput, concernRecord, projectInput } from "../netlify/server/domain.ts";
import type { Budget, Concern, Project } from "../netlify/server/domain.ts";
import * as schema from "./schema.ts";

const connect = () => drizzle({ client: getDatabase(), schema });
type Database = ReturnType<typeof connect>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Store = Pick<Transaction, "select" | "insert" | "update" | "delete" | "execute">;

let database: Database | undefined;
let initialization: Promise<void> | undefined;

export async function seedRecords(store: Store) {
  await store.insert(schema.projects).values(seed.projects.map(item => ({ id: item.id, data: projectInput.parse(item) }))).onConflictDoNothing();
  await store.insert(schema.budgets).values(seed.budgets.map(item => ({ id: item.id, data: budgetInput.parse(item) }))).onConflictDoNothing();
  await store.insert(schema.concerns).values(seed.concerns.map(item => ({ id: item.id, data: concernRecord.parse(item) }))).onConflictDoNothing();
}

export async function repository() {
  const connection = database ??= connect();
  initialization ??= connection.transaction(async store => {
    await lockQueue(store);
    await seedRecords(store);
  }).catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  return connection;
}

export async function listProjects(store: Store) {
  return (await store.select().from(schema.projects).orderBy(schema.projects.id)).map(row => row.data).filter(item => !item.archived);
}

export async function listBudgets(store: Store) {
  return (await store.select().from(schema.budgets).orderBy(schema.budgets.id)).map(row => row.data);
}

export async function listConcerns(store: Store) {
  let position = 0;
  return (await store.select().from(schema.concerns).orderBy(asc(schema.concerns.queueOrder))).map(({ data }) => ({
    ...data, queue_position: data.status === "queued" ? ++position : 0,
  }));
}

export async function findProject(store: Store, id: string, lock = false) {
  const query = store.select().from(schema.projects).where(eq(schema.projects.id, id));
  const [row] = await (lock ? query.for("update") : query);
  return row?.data;
}

export async function findConcern(store: Store, id: string) {
  const [row] = await store.select().from(schema.concerns).where(eq(schema.concerns.id, id)).for("update");
  return row?.data;
}

export async function saveProject(store: Store, data: Project) {
  await store.update(schema.projects).set({ data }).where(eq(schema.projects.id, data.id));
  return data;
}

export async function saveBudget(store: Store, data: Budget) {
  return (await store.update(schema.budgets).set({ data }).where(eq(schema.budgets.id, data.id)).returning())[0]?.data;
}

export async function saveConcern(store: Store, data: Concern) {
  await store.update(schema.concerns).set({ data }).where(eq(schema.concerns.id, data.id));
  return data;
}

export function lockQueue(store: Store) {
  return store.execute(sql`select pg_advisory_xact_lock(291302, 1)`);
}

export async function addActivity(store: Store, admin: string, action: string, target: string) {
  await store.insert(schema.activity).values({ admin, action, target });
}

export function recentActivity(store: Store) {
  return store.select().from(schema.activity).orderBy(desc(schema.activity.id)).limit(100);
}
