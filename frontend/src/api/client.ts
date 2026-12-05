import type { Concern, Project, BudgetRecord } from "../types/domain";
import { getUser, login, logout, signup } from "@netlify/identity";
// Use Vite's same-origin proxy by default. This avoids browser CORS failures
// when Vite selects a different port, while still allowing an explicit API URL.
export const apiBase = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/$/, "");
const base = apiBase;
export const hostedAuth = import.meta.env.VITE_NETLIFY_AUTH === "true";
const hostedSession = "identity";
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (typeof options?.body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch(`${base}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    throw new Error(typeof body?.detail === "string" ? body.detail : "The request could not be completed. Please try again.");
  }
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("The API returned an unexpected response.");
  return response.json() as Promise<T>;
}
const adminHeaders = (token: string) => hostedAuth ? undefined : { Authorization: `Bearer ${token}` };
export type CitizenProfile = { id: string; nickname: string; email: string };
export type CitizenSession = { token: string; citizen: CitizenProfile };
type AdminSession = { token: string; username: string; role: string; must_change_password: boolean };

function citizenEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!email.endsWith("@anibs.sds.ph")) throw new Error("Use your @anibs.sds.ph community email address.");
  return email;
}

async function identityLogin<Profile>(email: string, password: string, path: string) {
  await login(email.trim(), password);
  try {
    return await request<Profile>(path);
  } catch (error) {
    await logout().catch(() => undefined);
    throw error;
  }
}
export const api = {
  summary: () => request<{ total_projects: number; by_status: Record<string, number>; total_allocated: number; total_spent: number }>("/summary"),
  projects: (query = "") => request<{ items: Project[]; total: number }>(`/projects${query}`),
  project: (id: string) => request<Project>(`/projects/${id}`),
  budget: (query = "") => request<{ items: BudgetRecord[]; total_allocated: number; total_spent: number }>(`/budget${query}`),
  concerns: (query = "") => request<{ items: Concern[]; total: number }>(`/concerns${query}`),
  concern: (id: string) => request<Concern>(`/concerns/${encodeURIComponent(id)}`),
  search: (query: string) => request<{ projects: Project[]; concerns: Concern[]; budget: BudgetRecord[] }>(`/search?q=${encodeURIComponent(query)}`),
  createConcern: (payload: unknown) => request<Concern>("/concerns", { method: "POST", body: JSON.stringify(payload) }),
  support: (id: string) => request<Concern>(`/concerns/${id}/support`, { method: "POST" }),
  queue: (pin: string) => request<{ items: Concern[] }>("/review/queue", { headers: { "X-Official-Pin": pin } }),
  reviewNext: (pin: string) => request<Concern>("/review/next", { method: "POST", headers: { "X-Official-Pin": pin } }),
  respond: (id: string, payload: unknown, pin: string) => request<Concern>(`/concerns/${id}/respond`, { method: "POST", headers: { "X-Official-Pin": pin }, body: JSON.stringify(payload) }),
  addUpdate: (id: string, payload: unknown, pin: string) => request<Project>(`/projects/${id}/updates`, { method: "POST", headers: { "X-Official-Pin": pin }, body: JSON.stringify(payload) }),
  async citizenSignup(input: { nickname: string; email: string; password: string }): Promise<CitizenSession | null> {
    if (!hostedAuth) return request<CitizenSession>("/auth/signup", { method: "POST", body: JSON.stringify(input) });
    const user = await signup(citizenEmail(input.email), input.password, { full_name: input.nickname.trim() });
    return user.confirmedAt ? { token: hostedSession, citizen: await request<CitizenProfile>("/auth/me") } : null;
  },
  async citizenLogin(email: string, password: string): Promise<CitizenSession> {
    if (!hostedAuth) return request<CitizenSession>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    return { token: hostedSession, citizen: await identityLogin<CitizenProfile>(citizenEmail(email), password, "/auth/me") };
  },
  async citizenMe(token: string) {
    if (hostedAuth && !await getUser()) throw new Error("Sign in to continue.");
    return request<CitizenProfile>("/auth/me", { headers: adminHeaders(token) });
  },
  citizenLogout: (token: string) => hostedAuth ? logout() : request<{ status: string }>("/auth/logout", { method: "POST", headers: adminHeaders(token) }),
  async adminLogin(username: string, password: string): Promise<AdminSession> {
    if (!hostedAuth) return request<AdminSession>("/admin/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    const account = await identityLogin<Pick<AdminSession, "username" | "role">>(username, password, "/admin/auth/me");
    return { ...account, token: hostedSession, must_change_password: false };
  },
  async adminMe(token: string) {
    if (hostedAuth && !await getUser()) throw new Error("Sign in to continue.");
    await request(hostedAuth ? "/admin/auth/me" : "/admin/dashboard", { headers: adminHeaders(token) });
  },
  adminLogout: (token: string) => hostedAuth ? logout() : request("/admin/auth/logout", { method: "POST", headers: adminHeaders(token) }),
  adminDashboard: (token: string) => request<{ total_projects: number; by_status: Record<string, number>; pending_concerns: number; total_allocated: number; total_spent: number }>("/admin/dashboard", { headers: adminHeaders(token) }),
  adminProjects: (token: string, query = "") => request<{ items: Project[]; total: number }>(`/admin/projects${query}`, { headers: adminHeaders(token) }),
  adminCreateProject: (token: string, payload: unknown) => request<Project>("/admin/projects", { method: "POST", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminAddUpdate: (token: string, id: string, payload: unknown) => request<Project>(`/admin/projects/${id}/updates`, { method: "POST", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminEditProject: (token: string, id: string, payload: unknown) => request<Project>(`/admin/projects/${id}`, { method: "PUT", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminArchiveProject: (token: string, id: string) => request<{ status: string }>(`/admin/projects/${id}`, { method: "DELETE", headers: adminHeaders(token) }),
  adminQueue: (token: string) => request<{ items: Concern[] }>("/admin/concerns/queue", { headers: adminHeaders(token) }),
  adminBudget: (token: string) => request<{ items: BudgetRecord[] }>("/admin/budget", { headers: adminHeaders(token) }),
  adminProcessNext: (token: string) => request<Concern>("/admin/concerns/next/process", { method: "POST", headers: adminHeaders(token) }),
  adminConcern: (token: string, id: string, payload: unknown) => request<Concern>(`/admin/concerns/${id}`, { method: "PUT", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminActivity: (token: string) => request<{ items: { admin: string; action: string; target: string; timestamp: string }[] }>("/admin/activity", { headers: adminHeaders(token) }),
};

