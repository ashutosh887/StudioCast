export const brand = {
  title: "StudioCast: The AI Story Director",
  tagline:
    "It reads your story like a listener, performs it like a full cast, and checks every line before the world hears it.",
  taglineShort: "Read. Directed. Quality-checked.",
  positioning: "The quality layer for AI-generated entertainment.",
} as const;

export const pitches = {
  oneSentence:
    "StudioCast reads your chapter like a listener, directs it into a multi-voice audio drama, then QCs its own audio before publish: the quality layer for AI-generated entertainment.",
  headline:
    "StudioCast is an AI Story Director. It reads your chapter like a real listener, tells you exactly where it's weak and how strong the cliffhanger is (grounded in published retention science), then turns the fixed chapter into a full multi-voice audio drama, and listens back to its own output to catch any line that sounds wrong before publish.",
  medium:
    "StudioCast is an AI Story Director for serialized audio fiction. A creator pastes a chapter and three things happen: an AI reads it like an impatient listener and flags exactly where it's weak (confusing scenes, a cliffhanger too soft to bring anyone back), with one-click fixes. Then it directs the chapter into a cinematic multi-voice audio drama: casting distinct voices, directing each line's emotion (\"whisper this in fear\"), placing sound effects and music. Finally, and this is the part nobody else builds, it listens back to its own audio before publish, catching mispronounced names, lines delivered flat when directed furious, and pacing drags, then regenerates only the flawed lines. Producing AI audio is easy now; trusting it is the unsolved problem. StudioCast is the quality layer.",
  short:
    "StudioCast is an AI Story Director. Paste a chapter: it critiques the story like a real listener and flags the weak cliffhanger, directs it into a multi-voice cinematic audio drama with emotion-directed performances, then listens back to its own output to catch flat deliveries and mispronunciations before publish. Making AI audio is easy; trusting it isn't. StudioCast is the quality layer.",
} as const;

export const stages = [
  {
    name: "Story Analysis",
    blurb:
      "Reads the chapter like your most impatient subscriber and scores the hook against real suspense research.",
  },
  {
    name: "The Director",
    blurb:
      "GPT-5.6 casts the voices, writes the performance for every line, and spots the sound.",
  },
  {
    name: "Audio QC",
    blurb:
      "Listens back to its own output before publish and holds any line that came out wrong.",
  },
] as const;

export const stageSurface = [
  {
    step: "stage 01",
    name: "Story Analysis",
    handoff: "hands over a cliffhanger band and the weakest beat",
    does: [
      "Cliffhanger band, with the rationale",
      "The weakest beat, rewritten in one click",
      "The emotional arc, named from six shapes",
      "A stability band on that arc label",
      "Second-episode hook score",
      "Foreshadowing setups, payoffs and open threads",
    ],
  },
  {
    step: "stage 02",
    name: "The Director",
    handoff: "hands over one direction per line",
    does: [
      "A cast per character, with the casting reasoning",
      "Emotion and delivery on every line",
      "SFX cues spotted from the prose",
      "A music bed chosen by mood",
      "The bed ducked under the dialogue",
      "Voice lock, so chapter two reuses the cast",
    ],
  },
  {
    step: "stage 03",
    name: "Audio QC",
    handoff: "hands over publish, or hold",
    does: [
      "Two emotion paths on every line",
      "A line is held only when both disagree with the direction",
      "The acoustic leg is an SER model, or a prosody proxy",
      "The audio judge is gpt-audio, never the director",
      "Every reading records which rung read it",
      "Transcript diff and word error rate, once the local transcriber is installed",
      "Pace against a words-per-minute band",
      "Measured loudness, or none at all",
      "Voice distinctiveness between characters",
      "Voice consistency within one character",
      "IPA and a respelling for every proper noun",
      "Regenerate one held line, and the verdict moves",
    ],
  },
  {
    step: "after the verdict",
    name: "Ship it",
    handoff: "hands the listener a link",
    does: [
      "The held take against the fix, side by side",
      "Publish to a share page, no account needed",
      "A mood cover generated for the scene",
      "MP3 export of what you published",
      "A public feed of published scenes",
      "Every verdict appended to the flywheel",
    ],
  },
] as const;

export const agreement = {
  columns: ["accuracy", "cohen kappa", "macro-F1"],
  rows: [
    { name: "Emotion", n: 30, figures: ["0.867", "0.843", "0.882"] },
    { name: "Story arc", n: 14, figures: ["0.857", "0.829", "0.781"] },
  ],
  caveat:
    "Scored against a hand-labeled public-domain set: agreement with human labels, never a claim about absolute quality. The emotion labels are written affect rather than recorded speech, and the story signals stay relative bands with rationale.",
} as const;

export const producerLimits = [
  "Reads the measurements. Never the audio.",
  "Never replaces the rule's verdict. Both are returned.",
  "Its confidence is self-reported and uncalibrated.",
  "Unknown stakes block. It does not guess.",
] as const;

export const modelRoles = [
  { model: "GPT-5.6 (Sol)", role: "Director and story critic; reads the chapter, writes the PerformanceScript." },
  { model: "gpt-audio", role: "Audio emotion judge; one leg of the QC dual path." },
  { model: "Prosody arousal proxy", role: "Acoustic emotion; the non-LLM leg of the QC dual path. Reads loudness, energy range and F0 variability straight from the PCM; no weights, so it always runs." },
  { model: "emotion2vec / wav2vec2 SER", role: "Upgrades that acoustic leg to a trained model where the weights are installed. Not present in this build, so the proxy carries it, and every line records which rung read it." },
  { model: "ElevenLabs Eleven v3", role: "Multi-speaker dialogue render." },
  { model: "whisper / WhisperX (local)", role: "Transcription and word-level alignment for the round-trip diff. Requires local weights; without them the transcript check reports nothing rather than assuming a match." },
  { model: "Resemblyzer", role: "Voice consistency and character-distinctiveness cosine. Casting presence is verified today; the cosine stays null until the weights are installed rather than being estimated." },
] as const;

export const modelHonesty =
  "GPT-5.6 is the director and the story critic. The audio QC deliberately pairs OpenAI's gpt-audio with a non-LLM acoustic emotion model (an LLM judge plus an acoustic check) because neither is trustworthy on its own.";

export const judgeFramings = {
  technical:
    "A fiction-native, eval-rigorous closed loop. GPT-5.6 directs and critiques the text; the audio QC pairs an LLM judge with an acoustic emotion model. Strict-schema structured outputs, dual-path emotion with conservative agreement logic. It attacks the 80%-to-99% quality gap head-on.",
  business:
    "This makes the first three episodes' cliffhangers land and stops a bad render from ever shipping: retention, not virality. No dark patterns; just better stories people come back to after twelve months.",
  vc: "Wedge: QC for audio drama. Moat: a QC-data flywheel, where every flagged line and human accept-or-reject trains the next quality model. Scale: multilingual, Bharat-first, the quality layer every AI-content platform ends up needing.",
  data: "Fix your data first, so we made the output a governed dataset. Every QC run writes structured eval traces with MLflow-style logging: grounding, evals, and governance by design.",
} as const;

export const hostileQA = [
  {
    q: "What did AI build vs what did you build?",
    a: "The models are components: GPT-5.6 reasons, ElevenLabs renders, whisper transcribes. We built the closed loop around them: the rubric-anchored story critic grounded in retention science, the dual-path emotion QC, the schema contracts, and the mixing pipeline. The listen-back QC loop is the part nobody else ships.",
  },
  {
    q: "Why is this a company, not a feature?",
    a: "Every platform generating AI media hits the same wall: quality at scale. QC is horizontal, it compounds with data, and it's the one layer that improves every other model's output. That's a company.",
  },
  {
    q: "Pocket FM already has a production AI Suite. Why is this different?",
    a: "Those agents are authoring tools: writer-side, text. StudioCast is output-side: it reacts as a listener and it QCs the rendered audio, a stage with no automated check today. It plugs in after production, not against it.",
  },
  {
    q: "How accurate is your emotion detection, really?",
    a: "Honestly: acoustic SER tops out around 72 to 79 percent on IEMOCAP, audio-LLMs around 0.66 on AHELM, and much of that signal is content, not sound. That's exactly why we run two paths and only flag a line when both disagree with the direction, and why we report a measured agreement number, not a marketing accuracy. We flag direction-versus-delivery mismatch; we don't claim to read true emotion.",
  },
  {
    q: "Why ElevenLabs at an OpenAI event?",
    a: "OpenAI TTS is one voice per call; it can't do multi-speaker drama. Eleven v3 is the only production API that renders a true multi-speaker scene in one call. GPT-5.6 is the brain (director and story critic), and the audio QC runs on gpt-audio; ElevenLabs is one actor. Pocket FM already runs on ElevenLabs too.",
  },
  {
    q: "Isn't the story critic just an LLM opinion?",
    a: "LLM judges have real failures (position bias, calibration, self-preference), and models can't estimate absolute suspense. So we anchor to Brewer-Lichtenstein structures, use multi-sample self-consistency, ground in retention science, and only ever output relative flags with rationale. Never a churn number.",
  },
  {
    q: "Did you fake the planted flaw?",
    a: "No. QC runs live on fresh output; v3 is nondeterministic so flaws happen, and we honestly cast a monotone voice on one furious line. We keep a pre-rendered flawed clip only as a wifi fallback, and we'll tell you when it's on. The detector code is identical either way.",
  },
  {
    q: "What about latency? This can't be real-time.",
    a: "Correct, and we don't claim it. The story report is seconds; a one-to-two-minute scene renders in about thirty to sixty; QC is fifteen to thirty. It's a pre-publish tool, and pre-publish is exactly where QC belongs.",
  },
  {
    q: "How is this defensible? Anyone can call these APIs.",
    a: "The moat isn't the API calls; it's the QC-data flywheel. Every flagged line and human accept-or-reject becomes labeled training data for a quality model. Frontier models saturate and collapse on long-horizon narrative; the winning asset is domain eval data, and we generate it on every run.",
  },
  {
    q: "Does this actually move retention, or is that hand-wavy?",
    a: "We don't claim a churn number; that's unvalidatable. We strengthen the mechanisms retention is known to depend on: cliffhanger structure and defect-free delivery. Nayak's own 12-month retention comes from story quality; we're a quality instrument for it.",
  },
] as const;

export const cliffhangerBands = {
  bands: [
    { label: "Weak", range: [0, 39] },
    { label: "Moderate", range: [40, 69] },
    { label: "Strong", range: [70, 100] },
  ],
  scoreDisclaimer:
    "Shown as a rubric-anchored band with rationale and citations: a relative flag, not a validated metric. The 0-100 value stays internal, used only for sorting.",
} as const;

export const readerReactionSamples = [
  "Wait, who's talking here?",
  "Saw that twist coming a mile off.",
  "Okay. I need the next episode.",
] as const;

export const abMoment = {
  before: "Same passage, no direction: one flat voice.",
  after: "Now here's StudioCast.",
} as const;

export const verdicts = ["publish", "hold"] as const;

export const share = {
  badge: "Made with StudioCast",
  remixCta: "Remix this chapter",
  ogTitle: (sceneTitle: string) => `${sceneTitle}: a StudioCast audio drama`,
  ogDescription: "Directed, performed, and quality-checked before you hear it.",
  listenerNote: "No account needed. Press play.",
} as const;

export const pricing = {
  freeName: "Free",
  freePrice: "$0 / month",
  freeTerms:
    "3 scenes a month. Every share carries the \"Made with StudioCast\" badge. Quality-checked, with a cap on re-runs.",
  creatorName: "Creator",
  creatorPrice: "~$24 / month",
  creatorTerms:
    "About 120 rendered minutes a month, unlimited quality checks, no attribution required, MP3/WAV export, and a voice cast that stays consistent across chapters.",
  allowanceNote:
    "These are the published plan allowances, not measurements. Nothing in this build counts your work against them.",
  notMetered: [
    "There is no usage table and no meter. The API never counts a render, a re-run or a quality check, so no request is refused for being over an allowance.",
    "Rendered minutes are not tracked. The length above is the audio you published, measured on the render, and it misses every take you did not publish.",
    "Quality checks are not counted on either plan. The build keeps no tally to compare against the allowance.",
    "There is no payment path yet, so no plan changes here and nothing on this page charges you.",
  ],
} as const;

export const roles = {
  creator: "Writers who paste a chapter and get it read, directed, and checked.",
  reviewer: "The person who acts on a publish-or-hold verdict before it ships.",
  listener: "Anyone with a share link. They just press play.",
} as const;

export const bannedClaims = [
  "predict churn or drop-off",
  "X% of listeners will pay",
  "any absolute suspense number presented as ground truth",
  "emotion detection is 95% accurate (unless it is the measured test-set figure)",
  "a precise Pocket FM series count; say \"tens of thousands\" instead",
] as const;
