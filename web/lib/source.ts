const SOURCE_KEY = "studiocast:source";
const LABEL_KEY = "studiocast:source:label";
export const MODE_EVENT = "studiocast:mode";

export interface Source {
  text: string;
  label: string;
}

export function writeSource(text: string, label: string): void {
  sessionStorage.setItem(SOURCE_KEY, text);
  sessionStorage.setItem(LABEL_KEY, label);
  for (const stage of ["analyze", "direct", "qc"]) {
    sessionStorage.removeItem(`studiocast:job:${stage}`);
  }
}

export function readSource(): Promise<Source | null> {
  return Promise.resolve().then(() => {
    const text = sessionStorage.getItem(SOURCE_KEY);
    if (!text) return null;
    return { text, label: sessionStorage.getItem(LABEL_KEY) || "Your script" };
  });
}
