export const CHAPTER_ACCEPT = ".txt,.md,.markdown,.docx,.pdf";
export const CHAPTER_ACCEPT_LABEL = ".txt, .md, .docx or .pdf";
export const MAX_CHAPTER_BYTES = 10_000_000;
export const MAX_CHAPTER_CHARS = 50_000;

export class ChapterFileError extends Error {}

const PLAIN = /\.(txt|md|markdown)$/i;
const DOCX = /\.docx$/i;
const PDF = /\.pdf$/i;

function reject(file: File): never {
  const kind = file.type.split("/")[0];
  if (kind === "audio" || kind === "video")
    throw new ChapterFileError(
      `${file.name} is a recording. StudioCast writes the audio, so a chapter comes in as text: ${CHAPTER_ACCEPT_LABEL}.`,
    );
  if (kind === "image")
    throw new ChapterFileError(
      `${file.name} is an image, and nothing here reads text off a picture. Upload ${CHAPTER_ACCEPT_LABEL}.`,
    );
  throw new ChapterFileError(`${file.name} is not a chapter. Upload ${CHAPTER_ACCEPT_LABEL}.`);
}

async function fromDocx(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value;
}

async function fromPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(
      content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  }
  await doc.cleanup();
  return pages.filter(Boolean).join("\n\n");
}

/** Reads one chapter out of an uploaded file, or throws a ChapterFileError a user can act on. */
export async function readChapterFile(file: File): Promise<{ text: string; title: string }> {
  if (file.size > MAX_CHAPTER_BYTES)
    throw new ChapterFileError(
      `${file.name} is larger than ${MAX_CHAPTER_BYTES / 1_000_000} MB. Split it into chapters.`,
    );

  let text: string;
  if (PLAIN.test(file.name) || file.type.startsWith("text/")) text = await file.text();
  else if (DOCX.test(file.name)) text = await fromDocx(file);
  else if (PDF.test(file.name)) text = await fromPdf(file);
  else reject(file);

  const trimmed = text.trim();
  if (!trimmed)
    throw new ChapterFileError(
      `${file.name} carries no readable text. A scanned page needs OCR before it can be a chapter.`,
    );

  return {
    text: trimmed.slice(0, MAX_CHAPTER_CHARS),
    title: file.name.replace(/\.[^.]+$/, ""),
  };
}
