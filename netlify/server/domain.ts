import { z } from "zod";

const date = z.iso.date();
const id = z.string().min(1).max(120);
const money = z.number().nonnegative();
const percent = z.number().int().min(0).max(100);
const document = z.object({ id, title: z.string(), type: z.enum(["pdf", "image", "other"]), url: z.string(), uploaded_on: date });
export const projectStatus = z.enum(["planned", "ongoing", "delayed", "completed", "cancelled"]);
const progress = z.object({ id, date, note: z.string(), percent_complete: percent, photo_url: z.string().nullish(), posted_by: z.string() });
export const projectInput = z.object({
  id, name: z.string().trim().min(1).max(200), description: z.string(), category: z.string(),
  purok_or_location_name: z.string(), latitude: z.number(), longitude: z.number(),
  budget_allocated: money, budget_spent: money, start_date: date, target_end_date: date,
  status: projectStatus, updates: z.array(progress), documents: z.array(document).default([]), archived: z.boolean().default(false),
});
export const budgetInput = z.object({
  id, fiscal_year: z.number().int(), category: z.string(), allocated: money, spent: money,
  description: z.string(), documents: z.array(document).default([]),
});

const concernStatus = z.enum(["queued", "under_review", "responded", "resolved", "closed"]);
const responseInput = z.object({
  message: z.string().trim().min(3).max(2000),
  responder_name: z.string().default("Official"),
  responder_role: z.string().default("Barangay Information Officer"),
});
export const concernInput = z.object({
  type: z.enum(["suggestion", "problem_report", "question", "petition"]),
  title: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(2000),
  related_project_id: id.nullish(), submitted_by_name: z.string().trim().max(80).nullish(),
});
export const concernRecord = concernInput.extend({
  id, submitted_on: date, status: concernStatus, queue_position: z.number().int().nonnegative(),
  responses: z.array(responseInput.extend({ id, date })), petition_supporters: z.number().int().nonnegative(),
});
export const concernEdit = responseInput.partial().extend({ status: concernStatus.optional() });
export const updateInput = z.object({
  note: z.string().trim().min(3).max(1000), percent_complete: percent, status: projectStatus.nullish(),
  amount_spent: money.nullish(), update_date: date.nullish(), photo_url: z.string().nullish(),
  photo_urls: z.array(z.string()).max(5).optional(),
});

export type Project = z.output<typeof projectInput>;
export type Budget = z.output<typeof budgetInput>;
export type Concern = z.output<typeof concernRecord>;

export const today = () => new Date().toISOString().slice(0, 10);
export const recordId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export const includes = (value: string, query: string) => value.toLowerCase().includes(query.toLowerCase());
export const projectSearch = (project: Project, query: string) => includes(project.name, query.trim());

export function summarize(projects: Project[]) {
  return {
    total_projects: projects.length,
    by_status: Object.fromEntries(projectStatus.options.map(status => [status, projects.filter(project => project.status === status).length])),
    total_allocated: projects.reduce((sum, project) => sum + project.budget_allocated, 0),
    total_spent: projects.reduce((sum, project) => sum + project.budget_spent, 0),
    latest_updates: projects.flatMap(project => project.updates).sort((first, second) => second.date.localeCompare(first.date)).slice(0, 5),
  };
}
