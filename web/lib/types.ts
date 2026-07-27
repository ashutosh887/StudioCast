export interface Beat {
  index: number;
  summary: string;
  valence: number;
  tension: number;
}

export interface Cliffhanger {
  band: string;
  strength_0_100: number;
  rationale: string;
  citations: string[];
}

export interface Hotspot {
  location: string;
  issue: string;
  severity: string;
}

export interface Fix {
  target: string;
  suggestion: string;
}

export type Role = "creator" | "reviewer" | "listener";

export interface User {
  clerk_user_id: string;
  email: string;
  name: string;
  image_url: string;
  role: Role;
  plan_tier: string;
  created_at: number | null;
}

export interface MonthlyUsage {
  since: number;
  events: number;
  by_kind: Record<string, number>;
  rendered_seconds: number;
  measured_renders: number;
  unmeasured_renders: number;
}

export interface AccessWindow {
  all_access: boolean;
  until: string | null;
  reason: string;
}

export interface DashboardData {
  user: User;
  scenes: Scene[];
  total_scenes: number;
  total_views: number;
  usage: MonthlyUsage;
  access: AccessWindow;
}

export interface Scene {
  short_id: string;
  title: string;
  render: string | null;
  cover: string | null;
  verdict: string;
  duration_s: number | null;
  characters: string[];
  mood: string;
  render_url: string | null;
  cover_url: string | null;
  view_count: number;
}

export interface RewriteResult {
  target: string;
  rewrite: string;
  rationale: string;
  source: "demo" | "live" | null;
}

export interface ForeshadowPair {
  setup: string;
  payoff: string | null;
  status: "paid_off" | "open";
}

export interface ConsistencyBand {
  arc: string;
  fit: number;
  stability: number;
  samples: number;
  band: number;
}

export interface PersonaReaction {
  persona: string;
  engagement: "low" | "medium" | "high";
  confusion_points: string[];
  reaction: string;
}

export interface AudiencePanel {
  reactions: PersonaReaction[];
  disagreement: string | null;
  note: string;
}

export interface PlanStep {
  routine: string;
  depth: "skip" | "light" | "full";
  why: string;
}

export interface ProducerPlan {
  steps: PlanStep[];
  rationale: string;
}

export interface StoryHealthReport {
  beats: Beat[];
  cliffhanger: Cliffhanger;
  confusion_hotspots: Hotspot[];
  fix_suggestions: Fix[];
  arc_name: string;
  hook_score_0_100: number;
  consistency: ConsistencyBand | null;
  foreshadowing: ForeshadowPair[];
  audience: AudiencePanel | null;
  plan: ProducerPlan | null;
}

export interface Cast {
  name: string;
  voice_id: string;
  casting_rationale: string;
}

export interface Line {
  id: string;
  character: string;
  text: string;
  emotion: string;
  delivery: string;
  audio_tags: string[];
}

export interface Sfx {
  after_line_id: string | null;
  description: string;
}

export interface Music {
  at_line_id: string | null;
  mood: string;
}

export interface PerformanceScript {
  characters: Cast[];
  lines: Line[];
  sfx_cues: Sfx[];
  music_cues: Music[];
}

export interface QCFlag {
  line_id: string;
  type: string;
  detail: string;
  severity: string;
}

export interface QCSummary {
  verdict: "publish" | "hold";
  reasons: string[];
  flagged_line_ids: string[];
}

export interface LineCheck {
  line_id: string;
  transcript_match: boolean | null;
  wer: number | null;
  proper_noun_cer?: number | null;
  directed_emotion: string;
  detected_emotion: string;
  ser_emotion: string;
  audiollm_emotion: string;
  emotion_agreement: boolean;
  wpm: number;
  ser_basis?: "model" | "prosody" | "text" | null;
  audiollm_basis?: "audio_llm" | "text" | null;
  arousal?: number | null;
}

export interface VoicePair {
  pair: string;
  cosine: number | null;
  f0_separation_hz: number | null;
  basis: "prosody" | null;
  distinct: boolean;
}

export interface LineTiming {
  line_id: string;
  character: string;
  text: string;
  start_s: number;
  end_s: number;
}

export interface ABDemo {
  line_id: string;
  directed_emotion: string;
  flat_render: string;
  directed_render: string;
}

export interface SfxMatch {
  after_line_id: string | null;
  description: string;
  matched_asset: string | null;
  score: number;
  method: string;
}

export interface MusicMatch {
  at_line_id: string | null;
  mood: string;
  matched_bed: string | null;
  score: number;
  method: string;
}

export interface VoiceConsistency {
  character: string;
  lines: number;
  single_voice: boolean;
  cosine: number | null;
  consistent: boolean;
}

export interface PronunciationGuide {
  line_id: string | null;
  term: string;
  ipa: string;
  respelling: string;
}

export interface ProducerVerdict {
  decision: "publish" | "hold" | "regenerate";
  confidence: "low" | "medium" | "high";
  reasoning: string;
  overruled_rule: boolean;
  regenerate_line_ids: string[];
  basis: "model" | "policy";
}

export interface Series {
  id: string;
  owner_id: string | null;
  title: string;
  description: string;
  genre: string;
  cover_url: string | null;
  created_at: number;
  updated_at: number;
}

export interface Chapter {
  id: string;
  series_id: string;
  chapter_index: number;
  title: string;
  source_text: string;
  status: "draft" | "analyzed" | "rendered" | "published";
  render_id: string | null;
  qc_verdict: string | null;
  share_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface ChapterRow extends Chapter {
  series_title: string;
}

export interface SeriesDetail {
  series: Series;
  chapters: Chapter[];
}

export interface ReportCardRow {
  category: "Emotion" | "Pronunciation" | "Continuity" | "Pacing" | "Loudness";
  status: "clean" | "flagged" | "not_measured";
  findings: string[];
}

export interface QCReport {
  line_checks: LineCheck[];
  flags: QCFlag[];
  summary: QCSummary;
  lufs: number | null;
  render: string | null;
  duration_s: number | null;
  timeline: LineTiming[];
  ab_demo: ABDemo | null;
  voice_distinctiveness: VoicePair[];
  regenerated_line_ids: string[];
  sfx_matches: SfxMatch[];
  music_matches: MusicMatch[];
  voice_consistency: VoiceConsistency[];
  pronunciation: PronunciationGuide[];
  producer?: ProducerVerdict | null;
  report_card?: ReportCardRow[];
}

export interface Persona {
  id: string;
  label: string;
  rubric: string;
}

export interface FeatureSpec {
  personas: Persona[];
  audience_panel: boolean;
  audience_live_only: boolean;
  categories: string[];
  statuses: string[];
  lufs_target: number;
  lufs_tolerance: number;
  wpm_low: number;
  wpm_high: number;
  qc_report_card: boolean;
  series_library: boolean;
  mode: "demo" | "live";
}
