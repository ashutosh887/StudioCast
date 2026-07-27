import { ImageResponse } from "next/og";
import { brand } from "@/content/copy";
import { getScene } from "./scene";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = brand.title;

const MOODS: Record<string, [string, string]> = {
  tension: ["#1a1a2e", "#c1121f"],
  warmth: ["#2b1a12", "#f4a259"],
  action: ["#0d1b2a", "#e0aa3e"],
  ambient: ["#12232e", "#5e8b7e"],
  neutral: ["#18181b", "#a1a1aa"],
};

export default async function Cover({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getScene(id);
  const scene = result.status === "ok" ? result.scene : null;
  const [bg, accent] = MOODS[scene?.mood ?? "neutral"] ?? MOODS.neutral;
  const title = scene?.title ?? brand.title;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "80px",
          backgroundImage: `linear-gradient(135deg, ${bg} 0%, #000000 100%)`,
        }}
      >
        <div style={{ display: "flex", width: "64px", height: "6px", backgroundColor: accent }} />
        <div
          style={{
            display: "flex",
            fontSize: title.length > 44 ? 60 : 76,
            fontWeight: 700,
            letterSpacing: "-1px",
            lineHeight: 1.1,
            color: "#f4f4f5",
            textTransform: "uppercase",
          }}
        >
          {title}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ display: "flex", fontSize: 26, letterSpacing: "4px", color: accent }}>
            STUDIOCAST
          </div>
          <div style={{ display: "flex", fontSize: 20, color: "#a1a1aa" }}>
            {scene?.characters.length ? scene.characters.join(" · ") : brand.taglineShort}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
