from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Emotion = Literal["neutral", "happy", "sad", "angry", "fear", "surprise", "disgust"]
Severity = Literal["low", "medium", "high"]
CliffhangerBand = Literal["Weak", "Moderate", "Strong"]
FlagType = Literal["mispronunciation", "emotion", "pacing", "silence"]
Verdict = Literal["publish", "hold"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Beat(Strict):
    index: int
    summary: str
    valence: float = Field(ge=-1.0, le=1.0)
    tension: float = Field(ge=0.0, le=1.0)


class Cliffhanger(Strict):
    band: CliffhangerBand
    strength_0_100: int = Field(ge=0, le=100)
    rationale: str
    citations: list[str]


class ConfusionHotspot(Strict):
    location: str
    issue: str
    severity: Severity


class FixSuggestion(Strict):
    target: str
    suggestion: str

ForeshadowStatus = Literal["paid_off", "open"]


class ForeshadowPair(Strict):
    setup: str
    payoff: str | None
    status: ForeshadowStatus


class ConsistencyBand(Strict):
    arc: str
    fit: float = Field(ge=0.0, le=1.0)
    stability: float = Field(ge=0.0, le=1.0)
    samples: int = Field(ge=0)
    band: float = Field(ge=0.0)


Engagement = Literal["low", "medium", "high"]


class PersonaReaction(Strict):
    persona: str
    engagement: Engagement
    confusion_points: list[str]
    reaction: str


class AudiencePanel(Strict):
    reactions: list[PersonaReaction]
    disagreement: str | None
    note: str


PlanDepth = Literal["skip", "light", "full"]


class PlanStep(Strict):
    routine: str
    depth: PlanDepth
    why: str


class ProducerPlan(Strict):
    steps: list[PlanStep]
    rationale: str


class StoryHealthReport(Strict):
    beats: list[Beat]
    cliffhanger: Cliffhanger
    confusion_hotspots: list[ConfusionHotspot]
    fix_suggestions: list[FixSuggestion]
    arc_name: str
    hook_score_0_100: int = Field(ge=0, le=100)
    consistency: ConsistencyBand | None = None
    foreshadowing: list[ForeshadowPair] = Field(default_factory=list)
    audience: AudiencePanel | None = None
    plan: ProducerPlan | None = None


class RewriteResult(Strict):
    target: str
    rewrite: str
    rationale: str
    source: Literal["demo", "live"] | None = None


class CharacterCast(Strict):
    name: str
    voice_id: str
    casting_rationale: str


class Line(Strict):
    id: str
    character: str
    text: str
    emotion: Emotion
    delivery: str
    audio_tags: list[str]


class SfxCue(Strict):
    after_line_id: str | None
    description: str


class MusicCue(Strict):
    at_line_id: str | None
    mood: str


class PerformanceScript(Strict):
    characters: list[CharacterCast]
    lines: list[Line]
    sfx_cues: list[SfxCue]
    music_cues: list[MusicCue]

AcousticBasis = Literal["model", "prosody", "text"]
AudioLLMBasis = Literal["audio_llm", "text"]


class LineCheck(Strict):
    line_id: str
    transcript_match: bool | None = None
    wer: float | None = Field(default=None, ge=0.0)
    proper_noun_cer: float | None = Field(default=None, ge=0.0)
    directed_emotion: Emotion
    detected_emotion: Emotion
    ser_emotion: Emotion
    audiollm_emotion: Emotion
    emotion_agreement: bool
    wpm: float = Field(ge=0.0)
    ser_basis: AcousticBasis | None = None
    audiollm_basis: AudioLLMBasis | None = None
    arousal: float | None = Field(default=None, ge=0.0, le=1.0)


class VoicePair(Strict):
    pair: str
    cosine: float | None = Field(default=None, ge=-1.0, le=1.0)
    f0_separation_hz: float | None = None
    basis: Literal["prosody"] | None = None
    distinct: bool


class QCFlag(Strict):
    line_id: str
    type: FlagType
    detail: str
    severity: Severity


class QCSummary(Strict):
    verdict: Verdict
    reasons: list[str]
    flagged_line_ids: list[str]


class LineTiming(Strict):
    line_id: str
    character: str
    text: str
    start_s: float = Field(ge=0.0)
    end_s: float = Field(ge=0.0)


class ABDemo(Strict):
    line_id: str
    directed_emotion: Emotion
    flat_render: str
    directed_render: str


class SfxMatch(Strict):
    after_line_id: str | None
    description: str
    matched_asset: str | None
    score: float = Field(ge=0.0, le=1.0)
    method: str


class MusicMatch(Strict):
    at_line_id: str | None
    mood: str
    matched_bed: str | None
    score: float = Field(ge=0.0, le=1.0)
    method: str


class VoiceConsistency(Strict):
    character: str
    lines: int = Field(ge=0)
    single_voice: bool
    cosine: float | None = None
    consistent: bool


class PronunciationGuide(Strict):
    line_id: str | None
    term: str
    ipa: str
    respelling: str

ProducerDecision = Literal["publish", "hold", "regenerate"]
Confidence = Literal["low", "medium", "high"]
ProducerBasis = Literal["model", "policy"]


class ProducerVerdict(Strict):
    decision: ProducerDecision
    confidence: Confidence
    reasoning: str
    overruled_rule: bool
    regenerate_line_ids: list[str] = Field(default_factory=list)
    basis: ProducerBasis = "policy"


ChapterStatus = Literal["draft", "analyzed", "rendered", "published"]
MAX_CHAPTER_TEXT = 50_000


class Series(Strict):
    id: str
    owner_id: str | None = None
    title: str = Field(max_length=200)
    description: str = Field(default="", max_length=2000)
    genre: str = Field(default="", max_length=80)
    cover_url: str | None = None
    created_at: float
    updated_at: float


class Chapter(Strict):
    id: str
    series_id: str
    chapter_index: int = Field(ge=0)
    title: str = Field(max_length=200)
    source_text: str = Field(default="", max_length=MAX_CHAPTER_TEXT)
    status: ChapterStatus = "draft"
    render_id: str | None = None
    qc_verdict: str | None = None
    share_id: str | None = None
    created_at: float
    updated_at: float


class SeriesDetail(Strict):
    series: Series
    chapters: list[Chapter] = Field(default_factory=list)


class ChapterRow(Chapter):
    """A chapter with the series it belongs to, for the flat across-series listing."""

    series_title: str = Field(max_length=200)


class SeriesCreate(Strict):
    title: str = Field(max_length=200)
    description: str = Field(default="", max_length=2000)
    genre: str = Field(default="", max_length=80)


class ChapterUpsert(Strict):
    id: str | None = None
    title: str | None = Field(default=None, max_length=200)
    source_text: str | None = Field(default=None, max_length=MAX_CHAPTER_TEXT)
    chapter_index: int | None = Field(default=None, ge=0)
    status: ChapterStatus | None = None


ReportCategory = Literal["Emotion", "Pronunciation", "Continuity", "Pacing", "Loudness"]
ReportStatus = Literal["clean", "flagged", "not_measured"]


class ReportCardRow(Strict):
    category: ReportCategory
    status: ReportStatus
    findings: list[str] = Field(default_factory=list)


RenderBasis = Literal["openai", "local"]


class QCReport(Strict):
    line_checks: list[LineCheck]
    flags: list[QCFlag]
    summary: QCSummary
    lufs: float | None = None
    render: str | None = None
    dialogue: str | None = None
    duration_s: float | None = None
    timeline: list[LineTiming] = Field(default_factory=list)
    ab_demo: ABDemo | None = None
    voice_distinctiveness: list[VoicePair] = Field(default_factory=list)
    regenerated_line_ids: list[str] = Field(default_factory=list)
    sfx_matches: list[SfxMatch] = Field(default_factory=list)
    music_matches: list[MusicMatch] = Field(default_factory=list)
    voice_consistency: list[VoiceConsistency] = Field(default_factory=list)
    pronunciation: list[PronunciationGuide] = Field(default_factory=list)
    producer: ProducerVerdict | None = None
    report_card: list[ReportCardRow] = Field(default_factory=list)
    render_basis: RenderBasis | None = None

MAX_TEXT = 200_000
MAX_ID = 64


class AnalyzeRequest(Strict):
    text: str = Field(max_length=MAX_TEXT)
    fresh: bool = False


class DirectRequest(Strict):
    text: str = Field(max_length=MAX_TEXT)
    project_id: str = Field(default="demo", max_length=MAX_ID)
    fresh: bool = False


class QCRequest(Strict):
    text: str | None = Field(default=None, max_length=MAX_TEXT)
    script_job_id: str | None = Field(default=None, max_length=MAX_ID)
    analysis_job_id: str | None = Field(default=None, max_length=MAX_ID)
    fresh: bool = False

HumanAction = Literal["accepted_flag", "rejected_flag"]


class FeedbackRequest(Strict):
    text: str = Field(max_length=MAX_TEXT)
    line_id: str = Field(max_length=MAX_ID)
    action: HumanAction
    qc_job_id: str | None = Field(default=None, max_length=MAX_ID)


class RegenerateRequest(Strict):
    text: str = Field(max_length=MAX_TEXT)
    line_id: str = Field(max_length=MAX_ID)
    qc_job_id: str | None = Field(default=None, max_length=MAX_ID)
    script_job_id: str | None = Field(default=None, max_length=MAX_ID)


class JobCreated(Strict):
    job_id: str


class PublishRequest(Strict):
    text: str
    project_id: str = "demo"
    title: str | None = Field(default=None, max_length=200)
    qc_job_id: str | None = Field(default=None, max_length=MAX_ID)
    script_job_id: str | None = Field(default=None, max_length=MAX_ID)


class PublishResult(Strict):
    short_id: str

Role = Literal["creator", "reviewer", "listener"]


class User(Strict):
    clerk_user_id: str
    email: str
    name: str = ""
    image_url: str = ""
    role: Role = "creator"
    plan_tier: str = "free"
    created_at: float | None = None


class ProfileSync(Strict):
    email: str = Field(default="", max_length=320)
    name: str = Field(default="", max_length=200)
    image_url: str = Field(default="", max_length=1000)


class UserUpdate(Strict):
    name: str | None = Field(default=None, max_length=200)
    role: Role | None = None


class DevLoginRequest(Strict):
    email: str = Field(max_length=320)
    name: str = Field(default="", max_length=200)
    password: str = Field(default="", max_length=200)


class AuthToken(Strict):
    token: str
    user: User


class Scene(Strict):
    short_id: str
    title: str
    render: str | None
    cover: str | None
    verdict: str
    duration_s: float | None
    characters: list[str]
    mood: str
    render_url: str | None = None
    cover_url: str | None = None
    view_count: int = 0


class MonthlyUsage(Strict):
    """What the meter recorded this calendar month, which is not lifetime history."""

    since: float
    events: int
    by_kind: dict[str, int]
    rendered_seconds: float
    measured_renders: int
    unmeasured_renders: int


class DemoScene(Strict):
    label: str
    note: str
    text: str


Mode = Literal["demo", "live"]


class RunMode(Strict):
    mode: Mode
    reason: str
    live_available: bool = True


class Persona(Strict):
    id: str
    label: str
    rubric: str


class FeatureSpec(Strict):
    """What the flagged surfaces are made of, so a page describing them cannot drift from the code."""

    personas: list[Persona]
    audience_panel: bool
    audience_live_only: bool
    categories: list[str]
    statuses: list[str]
    lufs_target: float
    lufs_tolerance: float
    wpm_low: int
    wpm_high: int
    qc_report_card: bool
    series_library: bool
    mode: Mode


class AccessWindow(Strict):
    all_access: bool
    until: str | None = None
    reason: str


class DashboardData(Strict):
    user: User
    scenes: list[Scene]
    total_scenes: int
    total_views: int
    usage: MonthlyUsage
    access: AccessWindow
