/**
 * Authenticated calls for the studio surface. The bearer is read from Clerk per request rather than
 * cached: a session token expires in about a minute, so a copy kept in storage starts answering 401
 * while the user is still signed in.
 */

import { getToken } from "@clerk/nextjs";
import { API_BASE } from "./api";
import type { DashboardData, Role, User } from "./types";

const TIMEOUT_MS = 15000;

async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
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

export async function syncUser(profile: {
  email: string;
  name: string;
  image_url: string;
}): Promise<User> {
  return authed<User>("/auth/sync", { method: "POST", body: JSON.stringify(profile) });
}

export async function getDashboard(): Promise<DashboardData> {
  return authed<DashboardData>("/dashboard");
}

export async function updateProfile(patch: { name?: string; role?: Role }): Promise<User> {
  return authed<User>("/profile", { method: "PATCH", body: JSON.stringify(patch) });
}
