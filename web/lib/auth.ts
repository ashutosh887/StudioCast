import { API_BASE } from "./api";
import type { DashboardData, Role, User } from "./types";

const TOKEN_KEY = "studiocast_token";
const TIMEOUT_MS = 15000;

export const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

export async function devLogin(
  email: string,
  name: string,
  password = "",
): Promise<{ token: string; user: User }> {
  const result = await authed<{ token: string; user: User }>("/auth/dev-login", {
    method: "POST",
    body: JSON.stringify({ email, name, password }),
  });
  setToken(result.token);
  return result;
}

export async function getDashboard(): Promise<DashboardData> {
  return authed<DashboardData>("/dashboard");
}

export async function updateRole(role: Role): Promise<User> {
  return authed<User>("/profile", { method: "PATCH", body: JSON.stringify({ role }) });
}
