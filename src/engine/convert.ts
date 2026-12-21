import { type Doc, type Format, type ParseResult, emptyDoc, reindex } from "./types";
import { detect } from "./detect";
import { parseTtml, writeTtml } from "./ttml";
import { parseLrc, writeElrc, writeLrc } from "./lrc";
import { parseYrc, writeYrc } from "./yrc";
import { parseAss, writeAss } from "./ass";
import { autofix } from "./validate";

export interface FormatInfo {
  id: Exclude<Format, "unknown">;
  label: string;
  ext: string;
  mime: string;
  word: boolean;
  note: string;
}

export const FORMATS: FormatInfo[] = [
  { id: "ttml", label: "TTML", ext: "ttml", mime: "application/xml", word: true, note: "Word timing, millisecond precision." },
  { id: "elrc", label: "eLRC", ext: "lrc", mime: "text/plain", word: true, note: "Word timing, centisecond precision." },
  { id: "yrc", label: "YRC", ext: "yrc", mime: "text/plain", word: true, note: "Word timing, millisecond precision." },
  { id: "ass", label: "ASS", ext: "ass", mime: "text/plain", word: true, note: "Word timing via \\k tags, centisecond precision." },
  { id: "lrc", label: "LRC", ext: "lrc", mime: "text/plain", word: false, note: "Line timing only, centisecond precision." },
];

export function parseAny(text: string, hint?: Format): ParseResult {
  try {
    const f = hint && hint !== "unknown" ? hint : detect(text).format;
    switch (f) {
      case "ttml": return parseTtml(text);
      case "lrc":
      case "elrc": return parseLrc(text);
      case "yrc": return parseYrc(text);
      case "ass": return parseAss(text);
      default:
        return { ok: false, format: "unknown", doc: emptyDoc(), warnings: [], error: "Format not recognised. Paste TTML, LRC, eLRC, YRC or ASS content." };
    }
  } catch (e) {
    return { ok: false, format: "unknown", doc: emptyDoc(), warnings: [], error: "Unexpected failure: " + (e instanceof Error ? e.message : String(e)) };
  }
}

export function applyOffset(doc: Doc, ms: number): Doc {
  if (!ms) return doc;
  const sh = (v: number) => Math.max(0, v + ms);
  return reindex(
    { ...doc, lines: doc.lines.map((l) => ({ ...l, begin: sh(l.begin), end: sh(l.end), words: l.words.map((w) => ({ ...w, begin: sh(w.begin), end: sh(w.end) })) })) },
    true,
  );
}

export function lossyWarnings(doc: Doc, to: Format, from: Format): string[] {
  const w: string[] = [];
  const info = FORMATS.find((f) => f.id === to);
  if (!info) return w;
  if (!info.word && doc.timing === "word") w.push("Lossy: LRC keeps one time per line, so word timing is dropped. Use eLRC, YRC, ASS or TTML to keep it.");
  if (info.word && doc.timing === "line") w.push("Source has line timing only: each line is written as one unit. Run Auto-Sync to estimate word timing.");
  if (to === "lrc" || to === "elrc" || to === "ass") w.push("Precision: times are rounded to 10 ms.");
  if (from === "lrc" && to !== "lrc") w.push("LRC has no end times: line ends are taken from the next line.");
  return w;
}

export function serialize(doc: Doc, to: Format): string {
  switch (to) {
    case "ttml": return writeTtml(doc);
    case "lrc": return writeLrc(doc);
    case "elrc": return writeElrc(doc);
    case "yrc": return writeYrc(doc);
    case "ass": return writeAss(doc);
    default: return "";
  }
}

export interface ConvertOutcome {
  ok: boolean;
  text: string;
  from: Format;
  warnings: string[];
  error?: string;
  doc?: Doc;
  fixes: string[];
}

export function convertText(text: string, to: Format, opts: { offsetMs?: number; autofix?: boolean } = {}): ConvertOutcome {
  const parsed = parseAny(text);
  if (!parsed.ok) return { ok: false, text: "", from: parsed.format, warnings: parsed.warnings, error: parsed.error, fixes: [] };
  let doc = applyOffset(parsed.doc, opts.offsetMs ?? 0);
  let fixes: string[] = [];
  if (opts.autofix) {
    const r = autofix(doc);
    doc = r.doc;
    fixes = r.fixes;
  }
  return { ok: true, text: serialize(doc, to), from: parsed.format, warnings: [...parsed.warnings, ...lossyWarnings(doc, to, parsed.format)], doc, fixes };
}
