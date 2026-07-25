import { getToken } from "@clerk/nextjs";
import { API_BASE } from "./api";
import type { DashboardData, Role, User } from "./types";

const TIMEOUT_MS = 15000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }

  get transient(): boolean {
    return this.status === 0 || this.status >= 502;
  }
}

async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(`${path} could not be reached`, 0);
  }
  if (!res.ok) throw new ApiError(`${path} failed with ${res.status}`, res.status);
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
