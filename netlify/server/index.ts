import { getDeployStore, getStore } from "@netlify/blobs";
import type { Config } from "@netlify/server";
import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import * as tables from "../../db/schema.ts";
import {
  addActivity, findConcern, findProject, listBudgets, listConcerns, listProjects, lockQueue, recentActivity,
  repository, saveBudget, saveConcern, saveProject, seedRecords, type Store,
} from "../../db/repository.ts";
import { identity, isCitizen, requireAdmin } from "./auth.ts";
import { budgetInput, concernEdit, concernInput, includes, projectInput, projectSearch, recordId, summarize, today, updateInput, type Project } from "./domain.ts";

const app = new Hono();
const fail = (status: 400 | 401 | 403 | 404 | 409 | 413 | 422, message: string): never => {
  throw new HTTPException(status, { message });
};

async function payload<Schema extends z.ZodType>(context: Context, schema: Schema): Promise<z.output<Schema>> {
  const value: unknown = await context.req.json().catch(() => fail(400, "Expected a JSON request body"));
  const result = schema.safeParse(value);
  if (!result.success) return fail(422, result.error.issues.map(issue => `${issue.path.join(": ")}: ${issue.message}`).join("; "));
  return result.data;
}

function integerParam(value: string | undefined, fallback: number, max = Number.MAX_SAFE_INTEGER) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return fail(422, "Invalid pagination value");
  return parsed;
}

function filterProjects(items: Project[], query: Record<string, string>) {
  return items.filter(item => projectSearch(item, query.q ?? query.search ?? "") &&
    (!query.status || item.status === query.status) && (!query.category || item.category === query.category) &&
    (!query.min_budget || item.budget_allocated >= Number(query.min_budget)) && (!query.max_budget || item.budget_allocated <= Number(query.max_budget)) &&
    (!query.from || item.start_date >= query.from) && (!query.to || item.target_end_date <= query.to) &&
    (!query.location || includes(item.purok_or_location_name, query.location)));
}

app.onError((error, context) => {
  if (error instanceof HTTPException) return context.json({ detail: error.message }, error.status);
  const cause = error.cause as { code?: unknown } | undefined;
  const code = typeof cause?.code === "string" && /^[A-Z0-9_]{2,30}$/.test(cause.code) ? cause.code : undefined;
  console.error("BantayBaryo request failed", error.name, code ?? "", context.req.method, context.req.routePath);
  return context.json({ detail: "The service could not complete the request. Please try again." }, 500);
});
app.notFound(context => context.json({ detail: "Not found" }, 404));
app.use("/api/*", async (context, next) => {
  context.header("Cache-Control", "no-store");
  await next();
});
app.get("/api/health", context => context.json({ status: "ok", service: "BantayBaryo" }));
app.get("/api/summary", async context => context.json(summarize(await listProjects(await repository()))));
app.get("/api/projects", async context => {
  const query = context.req.query();
  const page = integerParam(query.page, 1);
  const pageSize = integerParam(query.page_size, 20, 100);
  const items = filterProjects(await listProjects(await repository()), query);
  if (query.sort === "budget" || query.sort === "budget_high_low") items.sort((first, second) => second.budget_allocated - first.budget_allocated);
  else if (query.sort === "progress") items.sort((first, second) => (second.updates.at(-1)?.percent_complete ?? 0) - (first.updates.at(-1)?.percent_complete ?? 0));
  else if (query.sort === "newest") items.sort((first, second) => second.start_date.localeCompare(first.start_date));
  const start = (page - 1) * pageSize;
  return context.json({ items: items.slice(start, start + pageSize), total: items.length, page, page_size: pageSize });
});
app.get("/api/projects/:id", async context => {
  const project = await findProject(await repository(), context.req.param("id"));
  if (!project || project.archived) return fail(404, "Project not found");
  return context.json(project);
});
app.get("/api/budget", async context => {
  const { year, category } = context.req.query();
  const items = (await listBudgets(await repository())).filter(item => (!year || item.fiscal_year === Number(year)) && (!category || item.category === category));
  return context.json({ items, total_allocated: items.reduce((sum, item) => sum + item.allocated, 0), total_spent: items.reduce((sum, item) => sum + item.spent, 0) });
});
app.get("/api/budget/:id", async context => {
  const item = (await listBudgets(await repository())).find(record => record.id === context.req.param("id"));
  return item ? context.json(item) : fail(404, "Budget record not found");
});
app.get("/api/concerns", async context => {
  const query = context.req.query();
  const items = (await listConcerns(await repository())).filter(item => (!query.type || item.type === query.type) &&
    (!query.status || item.status === query.status) && (!query.project_id || item.related_project_id === query.project_id));
  if (query.sort === "supported") items.sort((first, second) => second.petition_supporters - first.petition_supporters);
  else items.reverse().sort((first, second) => second.submitted_on.localeCompare(first.submitted_on));
  return context.json({ items, total: items.length });
});
app.get("/api/concerns/:id", async context => {
  const item = (await listConcerns(await repository())).find(record => record.id === context.req.param("id"));
  return item ? context.json(item) : fail(404, "Concern not found");
});
app.post("/api/concerns", async context => {
  const input = await payload(context, concernInput);
  const item = await (await repository()).transaction(async store => {
    await lockQueue(store);
    const id = recordId("c");
    const queuePosition = (await listConcerns(store)).filter(record => record.status === "queued").length + 1;
    const data = { ...input, id, submitted_on: today(), status: "queued" as const, queue_position: queuePosition, responses: [], petition_supporters: 0 };
    await store.insert(tables.concerns).values({ id, data });
    return data;
  });
  return context.json(item);
});
app.post("/api/concerns/:id/support", async context => {
  const item = await (await repository()).transaction(async store => {
    const current = await findConcern(store, context.req.param("id"));
    if (!current) return fail(404, "Concern not found");
    if (current.type !== "petition") return fail(400, "Only petitions can receive support");
    return saveConcern(store, { ...current, petition_supporters: current.petition_supporters + 1 });
  });
  return context.json(item);
});
app.get("/api/search", async context => {
  const query = context.req.query("q") ?? "";
  const store = await repository();
  const [projects, concerns, budget] = await Promise.all([listProjects(store), listConcerns(store), listBudgets(store)]);
  return context.json({ projects: projects.filter(item => projectSearch(item, query)), concerns: concerns.filter(item => includes(`${item.title} ${item.message}`, query)), budget: budget.filter(item => includes(item.category, query)) });
});

app.get("/api/auth/me", async context => {
  const user = await identity(context);
  if (!user || !isCitizen(user)) return fail(401, "Sign in with a confirmed resident email address");
  return context.json({ id: user.id, nickname: user.name || user.email, email: user.email });
});
app.get("/api/admin/auth/me", async context => {
  const user = await requireAdmin(context);
  return context.json({ username: user.email, role: "admin" });
});

app.get("/api/admin/dashboard", async context => {
  await requireAdmin(context);
  const store = await repository();
  const [projects, concerns, activity] = await Promise.all([listProjects(store), listConcerns(store), recentActivity(store)]);
  return context.json({ ...summarize(projects), pending_concerns: concerns.filter(item => item.status === "queued").length, recent_activity: activity.slice(0, 10) });
});
app.get("/api/admin/projects", async context => {
  await requireAdmin(context);
  const items = filterProjects(await listProjects(await repository()), context.req.query());
  return context.json({ items, total: items.length });
});
app.post("/api/admin/projects", async context => {
  const user = await requireAdmin(context);
  const data = await payload(context, projectInput);
  await (await repository()).transaction(async store => {
    const created = await store.insert(tables.projects).values({ id: data.id, data }).onConflictDoNothing().returning();
    if (!created.length) return fail(409, "Project ID already exists");
    await addActivity(store, user.email ?? user.id, "create_project", data.id);
  });
  return context.json(data);
});
app.put("/api/admin/projects/:id", async context => {
  const user = await requireAdmin(context);
  const id = context.req.param("id");
  const input = await payload(context, projectInput);
  const project = await (await repository()).transaction(async store => {
    const current = await findProject(store, id, true);
    if (!current) return fail(404, "Project not found");
    const updated = await saveProject(store, { ...input, id, archived: current.archived });
    await addActivity(store, user.email ?? user.id, "edit_project", id);
    return updated;
  });
  return context.json(project);
});
app.delete("/api/admin/projects/:id", async context => {
  const user = await requireAdmin(context);
  const id = context.req.param("id");
  await (await repository()).transaction(async store => {
    const current = await findProject(store, id, true);
    if (!current) return fail(404, "Project not found");
    await saveProject(store, { ...current, archived: true });
    await addActivity(store, user.email ?? user.id, "archive_project", id);
  });
  return context.json({ status: "archived", id });
});

async function addUpdate(context: Context) {
  const user = await requireAdmin(context);
  const id = context.req.param("id") ?? "";
  const input = await payload(context, updateInput);
  const project = await (await repository()).transaction(async store => {
    const current = await findProject(store, id, true);
    if (!current || current.archived) return fail(404, "Project not found");
    const updates = [...current.updates, { id: recordId("u"), date: input.update_date ?? today(), note: input.note,
      percent_complete: input.percent_complete, photo_url: input.photo_urls?.[0] ?? input.photo_url, posted_by: user.name || "Official" }];
    updates.sort((first, second) => first.date.localeCompare(second.date));
    const updated = await saveProject(store, { ...current, updates, status: input.status ?? current.status, budget_spent: input.amount_spent ?? current.budget_spent });
    await addActivity(store, user.email ?? user.id, "post_update", id);
    return updated;
  });
  return context.json(project);
}
app.post("/api/admin/projects/:id/updates", addUpdate);
app.post("/api/projects/:id/updates", addUpdate);

app.get("/api/admin/budget", async context => {
  await requireAdmin(context);
  return context.json({ items: await listBudgets(await repository()) });
});
app.post("/api/admin/budget", async context => {
  const user = await requireAdmin(context);
  const data = await payload(context, budgetInput);
  await (await repository()).transaction(async store => {
    const created = await store.insert(tables.budgets).values({ id: data.id, data }).onConflictDoNothing().returning();
    if (!created.length) return fail(409, "Budget record already exists");
    await addActivity(store, user.email ?? user.id, "create_budget", data.id);
  });
  return context.json(data);
});
app.put("/api/admin/budget/:id", async context => {
  const user = await requireAdmin(context);
  const id = context.req.param("id");
  const input = await payload(context, budgetInput);
  const data = await (await repository()).transaction(async store => {
    const updated = await saveBudget(store, { ...input, id });
    if (!updated) return fail(404, "Budget record not found");
    await addActivity(store, user.email ?? user.id, "edit_budget", id);
    return updated;
  });
  return context.json(data);
});

const queue = async (store: Store) => (await listConcerns(store)).filter(item => item.status === "queued");
async function reviewQueue(context: Context) {
  await requireAdmin(context);
  return context.json({ items: await queue(await repository()) });
}
async function reviewNext(context: Context) {
  const user = await requireAdmin(context);
  const item = await (await repository()).transaction(async store => {
    await lockQueue(store);
    const [next] = await queue(store);
    if (!next) return fail(404, "Review queue is empty");
    const current = await findConcern(store, next.id);
    if (!current) return fail(404, "Concern not found");
    const updated = await saveConcern(store, { ...current, status: "under_review", queue_position: 0 });
    await addActivity(store, user.email ?? user.id, "process_concern", next.id);
    return updated;
  });
  return context.json(item);
}
async function editConcern(context: Context) {
  const user = await requireAdmin(context);
  const id = context.req.param("id") ?? "";
  const input = await payload(context, context.req.method === "POST" ? concernEdit.required({ message: true }) : concernEdit);
  if (!input.message && !input.status) return fail(422, "Enter a response or select a status");
  const item = await (await repository()).transaction(async store => {
    await lockQueue(store);
    const current = await findConcern(store, id);
    if (!current) return fail(404, "Concern not found");
    const status = input.message ? "responded" : input.status ?? current.status;
    const responses = input.message ? [...current.responses, { id: recordId("r"), date: today(), message: input.message,
      responder_name: input.responder_name ?? user.name ?? "Official", responder_role: input.responder_role ?? "Barangay Information Officer" }] : current.responses;
    const updated = await saveConcern(store, { ...current, status, responses, queue_position: status === "queued" ? current.queue_position : 0 });
    await addActivity(store, user.email ?? user.id, "update_concern", id);
    return updated;
  });
  return context.json(item);
}
app.get("/api/admin/concerns/queue", reviewQueue);
app.get("/api/review/queue", reviewQueue);
app.post("/api/admin/concerns/next/process", reviewNext);
app.post("/api/review/next", reviewNext);
app.put("/api/admin/concerns/:id", editConcern);
app.post("/api/concerns/:id/respond", editConcern);
app.get("/api/admin/activity", async context => {
  await requireAdmin(context);
  return context.json({ items: await recentActivity(await repository()) });
});
app.post("/api/admin/reset", async context => {
  const user = await requireAdmin(context);
  await (await repository()).transaction(async store => {
    await lockQueue(store);
    await store.delete(tables.projects);
    await store.delete(tables.budgets);
    await store.delete(tables.concerns);
    await seedRecords(store);
    await addActivity(store, user.email ?? user.id, "reset_demo", "demo-data");
  });
  return context.json({ status: "reset" });
});

const uploadTypes: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const uploads = () => process.env.CONTEXT === "production" ? getStore("project-uploads") : getDeployStore("project-uploads");
const uploadLimit = 5 * 1024 * 1024;
app.post("/api/admin/uploads", async context => {
  await requireAdmin(context);
  if (Number(context.req.header("content-length")) > uploadLimit + 16384) return fail(413, "Image must be 5 MB or smaller");
  const form = await context.req.formData().catch(() => fail(400, "Expected a multipart upload"));
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "Select an image to upload");
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  if (!Object.hasOwn(uploadTypes, extension) || file.type !== uploadTypes[extension]) return fail(400, "Only jpg, png, and webp images are accepted");
  if (file.size > uploadLimit) return fail(413, "Image must be 5 MB or smaller");
  const filename = `${crypto.randomUUID()}.${extension}`;
  await uploads().set(filename, file);
  return context.json({ url: `/uploads/${filename}` });
});
app.get("/uploads/:filename", async context => {
  const filename = context.req.param("filename");
  if (!/^[a-f0-9-]{36}\.(jpe?g|png|webp)$/.test(filename)) return fail(404, "Image not found");
  const file = await uploads().get(filename, { type: "stream", consistency: "strong" });
  if (!file) return fail(404, "Image not found");
  return new Response(file, { headers: { "Content-Type": uploadTypes[filename.split(".").at(-1)!], "X-Content-Type-Options": "nosniff" } });
});

export default app;
export const config: Config = { path: ["/api/*", "/uploads/*"] };
