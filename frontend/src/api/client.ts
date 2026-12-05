import type { Concern, Project, BudgetRecord } from "../types/domain";
// Use Vite's same-origin proxy by default. This avoids browser CORS failures
// when Vite selects a different port, while still allowing an explicit API URL.
export const apiBase = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/$/, "");
const base = apiBase;
async function request<T>(path: string, options?: RequestInit): Promise<T> { const response = await fetch(`${base}${path}`, { headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) }, ...options }); if (!response.ok) { let message = "Unable to load demo data"; try { const body = await response.json() as { detail?: string }; message = body.detail ?? message; } catch { /* Keep the fallback message for non-JSON responses. */ } throw new Error(message); } return response.json() as Promise<T>; }
const adminHeaders = (token: string) => ({ Authorization: `Bearer ${token}` });
export type CitizenSession = { token: string; citizen: { id: string; nickname: string; email: string } };
export const api = {
  summary: () => request<{ total_projects: number; by_status: Record<string, number>; total_allocated: number; total_spent: number }>("/summary"),
  projects: (query = "") => request<{ items: Project[]; total: number }>(`/projects${query}`),
  project: (id: string) => request<Project>(`/projects/${id}`),
  budget: (query = "") => request<{ items: BudgetRecord[]; total_allocated: number; total_spent: number }>(`/budget${query}`),
  concerns: (query = "") => request<{ items: Concern[]; total: number }>(`/concerns${query}`),
  search: (query: string) => request<{ projects: Project[]; concerns: Concern[]; budget: BudgetRecord[] }>(`/search?q=${encodeURIComponent(query)}`),
  createConcern: (payload: unknown) => request<Concern>("/concerns", { method: "POST", body: JSON.stringify(payload) }),
  support: (id: string) => request<Concern>(`/concerns/${id}/support`, { method: "POST" }),
  queue: (pin: string) => request<{ items: Concern[] }>("/review/queue", { headers: { "X-Official-Pin": pin } }),
  reviewNext: (pin: string) => request<Concern>("/review/next", { method: "POST", headers: { "X-Official-Pin": pin } }),
  respond: (id: string, payload: unknown, pin: string) => request<Concern>(`/concerns/${id}/respond`, { method: "POST", headers: { "X-Official-Pin": pin }, body: JSON.stringify(payload) }),
  addUpdate: (id: string, payload: unknown, pin: string) => request<Project>(`/projects/${id}/updates`, { method: "POST", headers: { "X-Official-Pin": pin }, body: JSON.stringify(payload) }),
  citizenSignup: (payload: { nickname: string; email: string; password: string }) => request<CitizenSession>("/auth/signup", { method: "POST", body: JSON.stringify(payload) }),
  citizenLogin: (email: string, password: string) => request<CitizenSession>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  citizenMe: (token: string) => request<{ id: string; nickname: string; email: string }>("/auth/me", { headers: adminHeaders(token) }),
  citizenLogout: (token: string) => request<{ status: string }>("/auth/logout", { method: "POST", headers: adminHeaders(token) }),
  adminLogin: (username: string, password: string) => request<{ token: string; username: string; role: string; must_change_password: boolean }>("/admin/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  adminDashboard: (token: string) => request<{ total_projects: number; by_status: Record<string, number>; pending_concerns: number; total_allocated: number; total_spent: number }>("/admin/dashboard", { headers: adminHeaders(token) }),
  adminProjects: (token: string, query = "") => request<{ items: Project[]; total: number }>(`/admin/projects${query}`, { headers: adminHeaders(token) }),
  adminCreateProject: (token: string, payload: unknown) => request<Project>("/admin/projects", { method: "POST", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminAddUpdate: (token: string, id: string, payload: unknown) => request<Project>(`/admin/projects/${id}/updates`, { method: "POST", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminEditProject: (token: string, id: string, payload: unknown) => request<Project>(`/admin/projects/${id}`, { method: "PUT", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminArchiveProject: (token: string, id: string) => request<{ status: string }>(`/admin/projects/${id}`, { method: "DELETE", headers: adminHeaders(token) }),
  adminQueue: (token: string) => request<{ items: Concern[] }>("/admin/concerns/queue", { headers: adminHeaders(token) }),
  adminProcessNext: (token: string) => request<Concern>("/admin/concerns/next/process", { method: "POST", headers: adminHeaders(token) }),
  adminConcern: (token: string, id: string, payload: unknown) => request<Concern>(`/admin/concerns/${id}`, { method: "PUT", headers: adminHeaders(token), body: JSON.stringify(payload) }),
  adminActivity: (token: string) => request<{ items: { admin: string; action: string; target: string; timestamp: string }[] }>("/admin/activity", { headers: adminHeaders(token) }),
};

