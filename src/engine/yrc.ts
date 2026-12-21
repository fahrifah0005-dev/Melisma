import { type Doc, type ParseResult, type Word, emptyDoc } from "./types";
import { addSeg, buildDoc } from "./seg";

export function parseYrc(text: string): ParseResult {
  const fail = (error: string): ParseResult => ({ ok: false, format: "yrc", doc: emptyDoc(), warnings: [], error });
  try {
    const lines: Parameters<typeof buildDoc>[0] = [];
    for (const ln of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const m = /^\[(\d+),(\d+)\](.*)$/.exec(ln.trim() === "" ? "" : ln);
      if (!m) continue;
      const begin = parseInt(m[1], 10);
      const dur = parseInt(m[2], 10);
      const words: Word[] = [];
      for (const w of m[3].matchAll(/\((\d+),(\d+),(-?\d+)\)([^(]*)/g)) {
        const b = parseInt(w[1], 10);
        addSeg(words, w[4], b, b + parseInt(w[2], 10));
      }
      const plain = words.length ? words.map((w) => w.text).join(" ") : m[3].replace(/\(\d+,\d+,-?\d+\)/g, "").trim();
      lines.push({ begin, end: begin + dur, text: plain, words });
    }
    if (!lines.length) return fail("No YRC lines found. Lines look like [start,duration](start,duration,0)word.");
    return { ok: true, format: "yrc", doc: buildDoc(lines), warnings: [] };
  } catch (e) {
    return fail("Unexpected parser failure: " + (e instanceof Error ? e.message : String(e)));
  }
}

export function writeYrc(doc: Doc): string {
  return (
    doc.lines
      .map((l) => {
        const head = `[${Math.round(l.begin)},${Math.max(0, Math.round(l.end - l.begin))}]`;
        if (!l.words.length) return `${head}(${Math.round(l.begin)},${Math.max(0, Math.round(l.end - l.begin))},0)${l.text}`;
        return head + l.words.map((w, j) => `(${Math.round(w.begin)},${Math.max(0, Math.round(w.end - w.begin))},0)${w.text}${w.sp && j < l.words.length - 1 ? " " : ""}`).join("");
      })
      .join("\n") + "\n"
  );
}
