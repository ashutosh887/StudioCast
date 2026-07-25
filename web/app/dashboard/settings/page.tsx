"use client";

import { useClerk } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { roles } from "@/content/copy";
import { getDemoMode, setDemoMode, type DemoMode } from "@/lib/api";
import { updateProfile } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { useStudio } from "../DashboardView";
import { EYEBROW, Panel, READOUT, Stat } from "../panels";

const ROLES: Role[] = ["creator", "reviewer", "listener"];

export default function SettingsPage() {
  const { data, mergeUser } = useStudio();
  const { openUserProfile } = useClerk();
  const { user, access } = data;
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<DemoMode | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getDemoMode()
      .then((d) => alive && setDemo(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const toggleDemo = async () => {
    if (!demo || demoBusy) return;
    setDemoBusy(true);
    try {
      setDemo(await setDemoMode(!demo.demo_mode));
    } catch {
      setError("Could not change the run mode.");
    } finally {
      setDemoBusy(false);
    }
  };

  const trimmed = name.trim();
  const dirty = trimmed !== user.name || role !== user.role;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty || busy) return;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await updateProfile({
        ...(trimmed !== user.name ? { name: trimmed } : {}),
        ...(role !== user.role ? { role } : {}),
      });
      mergeUser(updated);
      setName(updated.name);
      setRole(updated.role);
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? `Not saved. ${err.message}.` : "Not saved. The request failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-5">
          {user.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image_url}
              alt=""
              className="size-12 shrink-0 rounded-full object-cover ring-1 ring-foreground/10"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground/10 font-mono text-[12px] font-medium uppercase"
            >
              {initials(user.name || user.email)}
            </span>
          )}
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="truncate font-display text-[1.375rem] font-semibold leading-none tracking-[-0.03em]">
              {user.name || "No display name set"}
            </span>
            <span className={`truncate ${READOUT}`}>{user.email}</span>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button
              onClick={() => openUserProfile()}
              variant="outline"
              size="sm"
              className="h-8 rounded-full px-3.5"
            >
              Manage sign-in
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-px border-t border-border bg-border sm:grid-cols-3">
          {[
            { label: "scenes on your account", value: data.total_scenes },
            { label: "total listens", value: data.total_views },
            { label: "account created", value: created(user.created_at) },
          ].map((s) => (
            <div key={s.label} className="bg-card px-5 py-4">
              <Stat label={s.label} value={s.value} />
            </div>
          ))}
        </div>
      </Card>

      {access.all_access && (
        <Card className="gap-0 py-0">
          <div className="flex flex-col gap-1.5 px-5 py-4">
            <span className={EYEBROW}>launch access</span>
            <p className="text-[0.9375rem] leading-relaxed">
              {access.until
                ? `Every feature is included on your account through ${readable(access.until)}. After that, features go back to being set by your plan.`
                : "The features on your account are set by your plan."}
            </p>
          </div>
        </Card>
      )}

      {demo && (
        <Card className="gap-0 py-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={EYEBROW}>run mode</span>
              <p className="text-[0.9375rem] leading-relaxed">{demo.reason}</p>
            </div>
            <Button
              onClick={toggleDemo}
              disabled={demoBusy}
              variant="outline"
              size="sm"
              className="h-8 shrink-0 rounded-full px-3.5"
            >
              {demoBusy ? "Switching…" : demo.demo_mode ? "Switch to live" : "Switch to demo"}
            </Button>
          </div>
        </Card>
      )}

      <Panel
        title="Name and role"
        hint="Your role changes what the studio puts in front of you. It does not limit what you can do."
      >
        <form onSubmit={save} className="flex flex-col gap-5 px-5 py-5">
          <label className="flex flex-col gap-2">
            <span className={EYEBROW}>display name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
              maxLength={200}
              placeholder={user.email.split("@")[0]}
              className="max-w-sm rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-foreground/25"
            />
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className={`pb-2 ${EYEBROW}`}>role</legend>
            {ROLES.map((r) => (
              <label
                key={r}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors ${
                  role === r
                    ? "border-foreground/25 bg-muted"
                    : "border-border hover:border-foreground/20"
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={role === r}
                  onChange={() => {
                    setRole(r);
                    setSaved(false);
                  }}
                  className="mt-[0.3rem] size-3.5 shrink-0 accent-foreground"
                />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-[0.875rem] font-medium capitalize leading-none">{r}</span>
                  <span className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                    {roles[r]}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              type="submit"
              disabled={!dirty || busy}
              size="sm"
              className="h-8 rounded-full px-4"
            >
              {busy ? "Saving…" : "Save changes"}
            </Button>
            {saved && !dirty && (
              <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                Saved.
              </span>
            )}
            {error && (
              <span className="font-mono text-[10px] tracking-[0.02em] text-destructive">
                {error}
              </span>
            )}
          </div>
        </form>
      </Panel>
    </>
  );
}

function created(at: number | null): string {
  if (!at) return "not recorded";
  return new Date(at * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function readable(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.valueOf())) return iso;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function initials(label: string): string {
  const parts = label.replace(/@.*/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
