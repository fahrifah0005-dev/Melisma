import { type Doc, type Line, type Word, reindex } from "./types";

/** Append a text segment as a word, tracking whitespace as the sp flag. */
export function addSeg(words: Word[], raw: string, begin: number, end: number): void {
  const lead = /^\s/.test(raw);
  const trail = /\s$/.test(raw);
  const t = raw.trim();
  if (lead && words.length) words[words.length - 1].sp = true;
  if (!t) return;
  words.push({ id: "", text: t, begin, end, sp: trail });
}

export function buildDoc(lines: Array<Pick<Line, "begin" | "end" | "text" | "words">>, meta: { title?: string; artist?: string } = {}): Doc {
  const doc: Doc = {
    ...meta,
    timing: "line",
    lines: lines.map((l, i) => ({ id: `l${i}`, begin: l.begin, end: l.end, text: l.text, words: l.words })),
  };
  return reindex(doc, true);
}

export const decodeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10))).replace(/&amp;/g, "&");

export const encodeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
