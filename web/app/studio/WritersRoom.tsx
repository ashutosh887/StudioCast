"use client";

export type AgentPhase = "idle" | "running" | "done" | "error";

const ROSTER: { stage: string; agents: { name: string; role: string }[] }[] = [
  {
    stage: "Story Analysis",
    agents: [{ name: "Story Analyst", role: "reads the chapter as an impatient listener" }],
  },
  {
    stage: "The Director",
    agents: [
      { name: "Showrunner", role: "directs an emotion and delivery per line" },
      { name: "Casting Director", role: "casts one distinct voice per character, then locks it" },
      { name: "SFX Spotter", role: "spots the music bed and the effect cues" },
    ],
  },
  {
    stage: "Audio QC",
    agents: [
      { name: "Transcript Auditor", role: "diffs the render against the script" },
      { name: "Emotion Auditor", role: "hears each line on two independent paths" },
      { name: "Pacing Auditor", role: "measures words per minute off the timeline" },
      { name: "Voice Auditor", role: "checks each character kept one voice" },
    ],
  },
  {
    stage: "Release",
    agents: [{ name: "Executive Producer", role: "reads the measurements and rules on release" }],
  },
];

const DOT: Record<AgentPhase, string> = {
  idle: "bg-muted-foreground/25",
  running: "animate-pulse bg-foreground",
  done: "bg-foreground/70",
  error: "bg-held",
};

export default function WritersRoom({ phases }: { phases: AgentPhase[] }) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-baseline justify-between border-b border-border px-5 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          the writers room
        </span>
        <span className="text-[0.75rem] text-muted-foreground">
          {phases.filter((p) => p === "done").length} of {phases.length} stages complete
        </span>
      </div>
      <div className="grid gap-x-5 gap-y-4 px-5 py-4 sm:grid-cols-2">
        {ROSTER.map((group, i) => (
          <div key={group.stage} className="flex flex-col gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {group.stage}
            </span>
            {group.agents.map((agent) => (
              <div key={agent.name} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`mt-[0.3rem] size-1.5 shrink-0 rounded-full ${DOT[phases[i] ?? "idle"]}`}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-[0.8125rem] font-medium leading-tight">{agent.name}</span>
                  <span className="text-[0.75rem] leading-snug text-muted-foreground">{agent.role}</span>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
