// Shared intermediate representation. All times are integer milliseconds.
export type Format = "ttml" | "lrc" | "elrc" | "yrc" | "ass" | "unknown";

export interface Word {
  id: string;
  text: string;
  begin: number;
  end: number;
  /** true when a space follows this word in the source */
  sp: boolean;
  verified?: boolean;
}

export interface Line {
  id: string;
  begin: number;
  end: number;
  /** plain text, always set. For word-timed lines it is derived from words. */
  text: string;
  words: Word[];
}

export interface Doc {
  title?: string;
  artist?: string;
  /** "word" when at least one line carries word timing */
  timing: "word" | "line";
  lines: Line[];
}

export interface ParseResult {
  ok: boolean;
  format: Format;
  doc: Doc;
  warnings: string[];
  error?: string;
}

export const emptyDoc = (): Doc => ({ timing: "line", lines: [] });

export function lineText(words: Word[]): string {
  let s = "";
  words.forEach((w, i) => {
    s += w.text;
    if (w.sp && i < words.length - 1) s += " ";
  });
  return s;
}

/** Rebuild ids, line bounds and derived text. Never moves words. */
export function reindex(doc: Doc, keepLineBounds = false): Doc {
  const lines = doc.lines.map((l, i) => {
    const words = l.words.map((w, j) => ({ ...w, id: `w${i}_${j}` }));
    const begin = !keepLineBounds && words.length ? words[0].begin : l.begin;
    const end = !keepLineBounds && words.length ? Math.max(...words.map((w) => w.end)) : l.end;
    return { id: `l${i}`, begin, end, words, text: words.length ? lineText(words) : l.text };
  });
  const timing = lines.some((l) => l.words.length > 0) ? "word" : "line";
  return { ...doc, lines, timing };
}

export function docEnd(doc: Doc): number {
  let e = 0;
  for (const l of doc.lines) e = Math.max(e, l.end, ...l.words.map((w) => w.end));
  return e;
}

export function countWords(doc: Doc): number {
  return doc.lines.reduce((n, l) => n + l.words.length, 0);
}

export function cloneDoc(doc: Doc): Doc {
  return { ...doc, lines: doc.lines.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w })) })) };
}
