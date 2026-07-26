export const brand = {
  title: "StudioCast - The AI Story Director",
  tagline:
    "It reads your story like a listener, performs it like a full cast, and checks every line before the world hears it.",
  taglineShort: "Read. Directed. Quality-checked.",
  positioning: "The quality layer for AI audio drama.",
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
      "Reads the chapter like your most impatient subscriber and diagnoses the hook against real suspense research.",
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
      { icon: "Anchor", title: "Cliffhanger band", body: "A relative band with the rationale and the sources behind it, never a score." },
      { icon: "PenLine", title: "One-click rewrite", body: "The weakest beat comes back stronger, labelled demo or live." },
      { icon: "Activity", title: "Emotional arc", body: "Named from six shapes, with the reference curve drawn over your own." },
      { icon: "ShieldCheck", title: "Stability band", body: "How well that label survives perturbing every beat, shaded on the curve." },
      { icon: "Gauge", title: "Second-episode hook", body: "A diagnostic of how hard the opening pulls into the next episode, as a band. Never a prediction." },
      { icon: "Magnet", title: "Foreshadowing", body: "Setups paired to payoffs, and the threads you left open." },
    ],
  },
  {
    step: "stage 02",
    name: "The Director",
    handoff: "hands over one direction per line",
    does: [
      { icon: "Users", title: "A cast per character", body: "With the reasoning for each voice, shown rather than hidden." },
      { icon: "Drama", title: "Emotion and delivery", body: "Every line gets a directed emotion and a delivery note." },
      { icon: "Volume2", title: "SFX spotted", body: "Cues read out of the prose and matched to a bed and SFX bank." },
      { icon: "Music", title: "Music bed by mood", body: "Chosen on the mood the Director spotted for that passage." },
      { icon: "Waves", title: "Ducked under dialogue", body: "Sidechain compression, so the bed drops when someone speaks." },
      { icon: "Lock", title: "Voice lock", body: "Casting persists, so chapter two reuses chapter one's cast." },
    ],
  },
  {
    step: "stage 03",
    name: "Audio QC",
    handoff: "hands over publish, or hold",
    does: [
      { icon: "SplitSquareHorizontal", title: "Two emotion paths", body: "An acoustic read and an audio LLM, run independently on every line." },
      { icon: "Scale", title: "Held only when both disagree", body: "One path agreeing with the direction is enough to clear the line." },
      { icon: "AudioLines", title: "The acoustic leg", body: "A local SER model where the weights exist, a prosody proxy otherwise." },
      { icon: "Ear", title: "The audio judge", body: "gpt-audio hears the render. The Director never grades its own work." },
      { icon: "Fingerprint", title: "Every reading records its rung", body: "A text-derived guess is never dressed up as having heard anything." },
      { icon: "FileSearch", title: "Transcript diff", body: "Word error rate per line, once the local transcriber is installed." },
      { icon: "Ruler", title: "Pace", body: "Words per minute measured off the render against a band." },
      { icon: "Gauge", title: "Loudness", body: "Measured with ffmpeg, or reported as not measured. Never assumed." },
      { icon: "GitCompare", title: "Voice distinctiveness", body: "How far apart two speakers sit, measured in pitch off the render." },
      { icon: "UserCheck", title: "Voice consistency", body: "One character, one voice, and a flag when someone was never cast." },
      { icon: "SpellCheck", title: "Pronunciation", body: "IPA and a respelling for every proper noun in the chapter." },
      { icon: "RefreshCw", title: "Regenerate one line", body: "The fix is re-measured, and the verdict moves on the measurement." },
    ],
  },
  {
    step: "after the verdict",
    name: "Ship it",
    handoff: "hands the listener a link",
    does: [
      { icon: "Repeat", title: "The held take against the fix", body: "Same line, same voice, side by side. Only the direction changed." },
      { icon: "Share2", title: "A share page", body: "Publish to a link that plays anywhere. No account needed." },
      { icon: "Image", title: "A generated cover", body: "Typographic artwork built for the scene from its own mood." },
      { icon: "Download", title: "MP3 export", body: "Download what you published, tagged and named." },
      { icon: "Rss", title: "A public feed", body: "Every published scene, with its verdict and its listens." },
      { icon: "Database", title: "Appended to the flywheel", body: "Every flag, and every time a human agreed or disagreed." },
    ],
  },
] as const;

export const consoleStages = [
  { step: "01", short: "read", title: "Story Analysis" },
  { step: "02", short: "direct", title: "The Director" },
  { step: "03", short: "listen back", title: "Audio QC" },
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

export const aroundTheStages = [
  {
    icon: "Library",
    title: "A series, not a scene",
    body: "Chapters live under a series, so a cast locked in chapter one still sounds like itself in chapter nine. Upload a chapter or paste one, and it autosaves.",
    href: "/series",
    cta: "Open the library",
  },
  {
    icon: "MessagesSquare",
    title: "A panel, not one verdict",
    body: "Listener personas read the chapter in parallel and are allowed to disagree. Where they split is the finding: agreement tells a writer nothing they did not already know.",
    href: "/audience",
    cta: "Meet the panel",
  },
  {
    icon: "ClipboardList",
    title: "A report card, not a wall",
    body: "Emotion, pronunciation, continuity, pacing and loudness each resolve to one row with its own findings, above the Producer's release decision.",
    href: "/report-card",
    cta: "Read the rows",
  },
] as const;

export const audiencePage = {
  eyebrow: "audience panel",
  title: "A panel, not one verdict",
  standfirst:
    "One reader tells you whether they liked it. A panel tells you who you lost. Each persona reads the same chapter in parallel, in character, and is allowed to disagree with the others.",
  disagreementTitle: "The split is the finding",
  disagreementBody:
    "Agreement tells a writer nothing they did not already know. So the panel reports where it divided: who stayed with the chapter, who left, and at which beat. That is the note worth acting on.",
  limits: [
    "A directional read of where a chapter divides an audience.",
    "Never a prediction of what any real listener will do.",
    "No number here is calibrated against behaviour.",
    "A persona that fails is dropped, never guessed at.",
  ],
  liveOnlyTitle: "This runs in live mode",
  liveOnlyBody:
    "The panel calls a model once per persona, so the cached demo path does not run it. Switch the console to live and the panel appears above the Director.",
} as const;

export const reportCardPage = {
  eyebrow: "chapter report card",
  title: "A report card, not a wall",
  standfirst:
    "Stage 3 measures a lot. Read raw, it is a wall of numbers nobody triages. The report card resolves every finding into one row per category, each carrying its own findings, above the Producer's release decision.",
  statusTitle: "Three statuses, and the third one matters",
  statuses: [
    {
      status: "clean",
      body: "Measured, and nothing was wrong.",
    },
    {
      status: "flagged",
      body: "Measured, and something was wrong. The findings name the lines.",
    },
    {
      status: "not_measured",
      body: "Nothing was checked, so nothing is claimed. An empty flag list means this as often as it means clean, and a row that cannot tell the difference is lying to a reviewer.",
    },
  ],
  rows: {
    Emotion:
      "Every rendered line is heard twice, once by an acoustic reading of the waveform and once by an audio-native model. A line is flagged only when both disagree with the direction it was given.",
    Pronunciation:
      "Proper nouns are diffed by character error rate rather than word error rate, because a mangled character name costs more than a dropped article. Each one carries an IPA guide and a respelling.",
    Continuity:
      "Whether each character held one voice across the chapter, and across the chapters before it. The cross-chapter reading needs voice-embedding weights, so where they are absent this row says so instead of reporting clean.",
    Pacing: "Words per minute read off the render's own timeline, not estimated from the script.",
    Loudness:
      "Integrated loudness measured off the file that ships, with ffmpeg. No render means no figure, and no figure means no row.",
  },
  derivedNote:
    "The card adds no measurement of its own. It reads the report Stage 3 already produced, which is why a category with nothing behind it can only report not_measured.",
} as const;

export const modelRoles = [
  { model: "GPT-5.6 (Sol)", role: "Director and story critic; reads the chapter, writes the PerformanceScript." },
  { model: "gpt-audio", role: "Audio emotion judge; one leg of the QC dual path." },
  { model: "Prosody arousal proxy", role: "Acoustic emotion; the non-LLM leg of the QC dual path. Reads loudness, energy range and F0 variability straight from the PCM; no weights, so it always runs." },
  { model: "emotion2vec / wav2vec2 SER", role: "Upgrades that acoustic leg to a trained model where the weights are installed. Not present in this build, so the proxy carries it, and every line records which rung read it." },
  { model: "OpenAI gpt-4o-mini-tts", role: "Multi-voice dialogue render, one voice per call stitched into the scene. It takes a delivery instruction, so the Director's emotion and delivery note reach the renderer." },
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
    a: "The models are components: GPT-5.6 reasons, OpenAI speech renders, whisper transcribes. We built the closed loop around them: the rubric-anchored story critic grounded in retention science, the dual-path emotion QC, the schema contracts, and the mixing pipeline. The listen-back QC loop is the part nobody else ships.",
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
    q: "Why is the whole stage path OpenAI?",
    a: "Because we got burned. The render started on a third-party voice API as the only hosted rung, and when that key died mid-build it took the entire live path with it. gpt-4o-mini-tts is now the top rung and it takes a delivery instruction, so the Director's emotion note reaches the renderer instead of being pasted into the words. A local model sits under it. GPT-5.6 directs and critiques, gpt-audio is one leg of the QC dual path, and the renderer is just one actor: every rung is labelled in the output.",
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
  downloadCta: "Download",
  ogTitle: (sceneTitle: string) => `${sceneTitle}: a StudioCast audio drama`,
  ogDescription: "Directed, performed, and quality-checked before you hear it.",
  listenerNote: "No account needed. Press play.",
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
