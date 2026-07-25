"use client";

import Link from "next/link";
import { producerLimits, stages } from "@/content/copy";
import { useStudio } from "../DashboardView";
import { Empty, EYEBROW, Panel, READOUT, VerdictBadge } from "../panels";

const SOURCE = "every scene on your account";

export default function PipelinesPage() {
  const { data } = useStudio();
  const { scenes } = data;

  const nothingPublished = (
    <Empty>
      Nothing published yet, so no stage has left a record.{" "}
      <Link href="/studio" className="rounded-sm underline underline-offset-4">
        Run a chapter through the pipeline &rarr;
      </Link>
    </Empty>
  );

  return (
    <>
      <Panel eyebrow="stage 01" title={stages[0].name} hint={stages[0].blurb}>
        <Empty>
          No per-scene record. The story report is read while you direct and is not stored on a
          published scene, so there is no figure to show here.
        </Empty>
      </Panel>

      <Panel eyebrow="stage 02" title={stages[1].name} hint={stages[1].blurb} source={SOURCE}>
        {scenes.length === 0 ? (
          nothingPublished
        ) : (
          <ul className="divide-y divide-border">
            {scenes.map((s) => (
              <li key={s.short_id} className="flex flex-col gap-1.5 px-5 py-3.5">
                <div className="flex items-baseline justify-between gap-4">
                  <SceneLink id={s.short_id} title={s.title} />
                  <span className={`shrink-0 ${READOUT}`}>{s.mood || "mood not recorded"}</span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={EYEBROW}>cast</span>
                  <span className="font-mono text-[10px] tracking-[0.04em]">
                    {s.characters.length === 0 ? "not recorded" : s.characters.join(", ")}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel eyebrow="stage 03" title={stages[2].name} hint={stages[2].blurb} source={SOURCE}>
        {scenes.length === 0 ? (
          nothingPublished
        ) : (
          <ul className="divide-y divide-border">
            {scenes.map((s) => (
              <li
                key={s.short_id}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <SceneLink id={s.short_id} title={s.title} />
                <div className="flex shrink-0 items-center gap-3">
                  <span className={READOUT}>
                    {s.duration_s ? `${s.duration_s}s` : "length not measured"}
                  </span>
                  <VerdictBadge verdict={s.verdict} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        eyebrow="above stage 03"
        title="The Producer"
        hint="The release decision reads what Audio QC measured and returns its own call beside the rule's, never in place of it."
        accent
      >
        <ul className="flex flex-col divide-y divide-border">
          {producerLimits.map((limit) => (
            <li
              key={limit}
              className="flex items-start gap-3 px-5 py-2.5 font-mono text-[10px] leading-relaxed tracking-[0.02em]"
            >
              <span aria-hidden="true" className="mt-[0.45rem] h-px w-3 shrink-0 bg-held" />
              {limit}
            </li>
          ))}
        </ul>
        <p className="border-t border-border px-5 py-3.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
          A published scene stores the rule&rsquo;s verdict only. The Producer&rsquo;s decision and
          confidence are returned at check time and are not kept per scene, so no decision is shown
          for a scene here.
        </p>
      </Panel>
    </>
  );
}

function SceneLink({ id, title }: { id: string; title: string }) {
  return (
    <Link
      href={`/scene/${id}`}
      className="min-w-0 truncate rounded-sm text-[0.9375rem] font-medium underline-offset-4 hover:underline"
    >
      {title}
    </Link>
  );
}
