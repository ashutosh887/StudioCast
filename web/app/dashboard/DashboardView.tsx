"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getDashboard, updateRole } from "@/lib/auth";
import type { DashboardData, Role } from "@/lib/types";

const ROLES: Role[] = ["creator", "reviewer", "listener"];

export default function DashboardView({ onSignOut }: { onSignOut?: () => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const d = await getDashboard();
        if (!cancelled) setData(d);
      } catch {
        if (!cancelled) setError("Could not load your studio — is the API running?");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function changeRole(role: Role) {
    try {
      const user = await updateRole(role);
      setData((prev) => (prev ? { ...prev, user } : prev));
    } catch {
      setError("Could not update role.");
    }
  }

  if (error) return <main className="mx-auto max-w-3xl px-6 py-24 text-sm text-red-600">{error}</main>;
  if (!data) return <main className="mx-auto max-w-3xl px-6 py-24 text-zinc-500">Loading your studio…</main>;

  const { user, scenes, total_scenes, total_views } = data;

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{user.name || user.email}</h1>
          <p className="mt-1 text-sm text-zinc-500">{user.email}</p>
        </div>
        {onSignOut && (
          <button onClick={onSignOut} className="text-xs font-mono text-zinc-500 underline hover:text-zinc-800">
            Sign out
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <span className="text-xs uppercase tracking-wide text-zinc-400">Role</span>
        {ROLES.map((r) => (
          <button
            key={r}
            onClick={() => changeRole(r)}
            className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
              user.role === r
                ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {r}
          </button>
        ))}
        <span className="ml-auto rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-500 dark:bg-zinc-800">
          {user.plan_tier} plan
        </span>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4">
        <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
          <div className="text-3xl font-semibold">{total_scenes}</div>
          <div className="mt-1 text-sm text-zinc-500">scenes published</div>
        </div>
        <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
          <div className="text-3xl font-semibold">{total_views}</div>
          <div className="mt-1 text-sm text-zinc-500">total listens</div>
        </div>
      </div>

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-zinc-400">Your scenes</h2>
      {scenes.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">
          Nothing published yet.{" "}
          <Link href="/studio" className="underline">
            Direct a scene →
          </Link>
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
          {scenes.map((s) => (
            <li key={s.short_id} className="flex items-center justify-between py-3">
              <div>
                <Link href={`/scene/${s.short_id}`} className="font-medium hover:underline">
                  {s.title}
                </Link>
                <div className="mt-0.5 text-xs text-zinc-500">
                  {s.characters.join(", ")} · {s.verdict}
                  {s.duration_s ? ` · ${s.duration_s}s` : ""}
                </div>
              </div>
              <span className="text-xs text-zinc-400">{s.view_count} listens</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
