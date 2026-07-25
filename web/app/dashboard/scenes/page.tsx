"use client";

import Link from "next/link";
import { useStudio } from "../DashboardView";
import { Empty, EYEBROW, Panel, READOUT, VerdictBadge } from "../panels";

const COLUMNS = ["scene", "verdict", "cast", "mood", "length", "listens"];

export default function ScenesPage() {
  const { data } = useStudio();
  const { scenes, total_scenes } = data;

  return (
    <Panel
      title={total_scenes === 1 ? "1 published scene" : `${total_scenes} published scenes`}
      hint="Everything you have shipped, with the verdict Audio QC returned before it went out."
      source="every scene on your account"
    >
      {scenes.length === 0 ? (
        <Empty>
          Nothing published yet.{" "}
          <Link href="/studio" className="rounded-sm underline underline-offset-4">
            Direct a scene &rarr;
          </Link>
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-border">
                {COLUMNS.map((c) => (
                  <th
                    key={c}
                    scope="col"
                    className={`px-5 py-2.5 font-normal ${EYEBROW} ${
                      c === "listens" ? "text-right" : ""
                    }`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {scenes.map((s) => (
                <tr key={s.short_id}>
                  <th scope="row" className="max-w-[18rem] px-5 py-3.5 font-normal">
                    <Link
                      href={`/scene/${s.short_id}`}
                      className="block truncate rounded-sm text-[0.9375rem] font-medium underline-offset-4 hover:underline"
                    >
                      {s.title}
                    </Link>
                  </th>
                  <td className="px-5 py-3.5">
                    <VerdictBadge verdict={s.verdict} />
                  </td>
                  <td className={`max-w-[14rem] px-5 py-3.5 ${READOUT}`}>
                    <span className="block truncate">{s.characters.join(", ")}</span>
                  </td>
                  <td className={`px-5 py-3.5 ${READOUT}`}>{s.mood || "not recorded"}</td>
                  <td className={`px-5 py-3.5 tabular-nums ${READOUT}`}>
                    {s.duration_s ? `${s.duration_s}s` : "not measured"}
                  </td>
                  <td className={`px-5 py-3.5 text-right tabular-nums ${READOUT}`}>
                    {s.view_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
