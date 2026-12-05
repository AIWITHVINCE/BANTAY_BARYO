import { getUser, verifyRequestOrigin, type User } from "@netlify/identity";
import { getCookie } from "hono/cookie";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

const siteOrigin = "BANTAYBARYO_SITE_ORIGIN";

export function isAdmin(user: User) {
  const initialAdmin = process.env.BANTAYBARYO_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(user.confirmedAt && (user.roles?.includes("admin") || (initialAdmin && user.email?.toLowerCase() === initialAdmin)));
}

export function isCitizen(user: User) {
  return Boolean(user.confirmedAt && user.email?.toLowerCase().endsWith("@anibs.sds.ph"));
}

export async function identity(context: Context): Promise<User | null> {
  const user = await getUser();
  if (user?.confirmedAt) return user;
  const token = getCookie(context, "nf_jwt");
  if (!token) return null;
  const origin = process.env[siteOrigin] || process.env.URL || "https://bantaybaryo.netlify.app";
  try {
    const response = await fetch(new URL("/.netlify/identity/user", origin), {
      headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const account = await response.json() as {
      id: string; email?: string; confirmed_at?: string;
      app_metadata?: { roles?: string[] }; user_metadata?: { full_name?: string };
    };
    return account.id ? { id: account.id, email: account.email, confirmedAt: account.confirmed_at,
      roles: account.app_metadata?.roles, name: account.user_metadata?.full_name } : null;
  } catch {
    return null;
  }
}

export function checkOrigin(request: Request) {
  try {
    verifyRequestOrigin(request);
  } catch {
    throw new HTTPException(403, { message: "Request origin is not allowed" });
  }
}

export async function requireAdmin(context: Context) {
  const user = await identity(context);
  if (!user) throw new HTTPException(401, { message: "Sign in as an official to continue" });
  if (!isAdmin(user)) throw new HTTPException(403, { message: "Official access is not assigned to this account" });
  if (context.req.method !== "GET" && context.req.method !== "HEAD") checkOrigin(context.req.raw);
  return user;
}
