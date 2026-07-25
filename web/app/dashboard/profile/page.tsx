"use client";

import { useClerk } from "@clerk/nextjs";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { roles } from "@/content/copy";
import { updateProfile } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { useStudio } from "../DashboardView";
import { EYEBROW, Panel, READOUT } from "../panels";

/**
 * PATCH /profile accepts exactly `name` and `role`, so those are the only two controls here and
 * every other field is shown read-only rather than faked into a form. A failure is surfaced with the
 * status the API returned instead of being swallowed into a generic message.
 */
const ROLES: Role[] = ["creator", "reviewer", "listener"];

const MANAGED = ["email address", "password", "profile picture", "account id"];

export default function ProfilePage() {
  const { data, mergeUser } = useStudio();
  const { openUserProfile } = useClerk();
  const { user } = data;
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(err instanceof Error ? `Not saved. ${err.message}.` : "Not saved. The request failed.");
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
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <Badge
              variant="outline"
              className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
            >
              {user.role}
            </Badge>
            <Badge
              variant="secondary"
              className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
            >
              {user.plan_tier} plan
            </Badge>
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-px border-t border-border bg-border sm:grid-cols-3">
          <Meta term="account id" value={user.clerk_user_id} />
          <Meta term="account created" value={created(user.created_at)} />
          <Meta term="plan tier" value={user.plan_tier} />
        </dl>
        <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>read from GET /dashboard</p>
      </Card>

      <Panel
        title="Name and role"
        hint="The two fields the API will change. Nothing else about the account is editable from here."
        source="changed with PATCH /profile"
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
                Saved. The API returned the updated record.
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

      <Panel
        title="Managed by your sign-in"
        hint="Identity belongs to Clerk, not to StudioCast. Change your email, password or picture in the Clerk account panel and this studio picks the change up on its next sign-in sync."
        action={
          <Button
            onClick={() => openUserProfile()}
            variant="outline"
            size="sm"
            className="h-8 rounded-full px-3.5"
          >
            Open account panel
          </Button>
        }
      >
        <ul className="divide-y divide-border">
          {MANAGED.map((field) => (
            <li key={field} className="flex items-baseline justify-between gap-4 px-5 py-2.5">
              <span className={EYEBROW}>{field}</span>
              <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                read only here
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

function Meta({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-card px-5 py-4">
      <dt className={EYEBROW}>{term}</dt>
      <dd className="truncate font-mono text-[11px] tracking-[0.02em]">{value}</dd>
    </div>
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

function initials(label: string): string {
  const parts = label.replace(/@.*/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
