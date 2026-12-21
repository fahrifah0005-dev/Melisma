import { type Doc, type ParseResult, type Word, emptyDoc, docEnd } from "./types";
import { fmtClock, parseClock } from "./timefmt";
import { addSeg, buildDoc, decodeXml, encodeXml } from "./seg";

function attrs(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = m[2] ?? m[3] ?? "";
  return o;
}

export function parseTtml(text: string): ParseResult {
  const fail = (error: string): ParseResult => ({ ok: false, format: "ttml", doc: emptyDoc(), warnings: [], error });
  try {
    if (!/<tt[\s>]/.test(text)) return fail("No <tt> root element found. Check that the file is TTML.");
    const warnings: string[] = [];
    const lines: Parameters<typeof buildDoc>[0] = [];
    let skipped = 0;
    for (const m of text.matchAll(/<p\b([^>]*?)(?:\/>|>([\s\S]*?)<\/p>)/g)) {
      const a = attrs(m[1]);
      const inner = (m[2] ?? "").replace(/<span\b[^>]*ttm:role="[^"]*"[^>]*>[\s\S]*?<\/span>/g, "");
      const lb = parseClock(a.begin);
      const le = parseClock(a.end);
      const words: Word[] = [];
      let last = 0;
      for (const s of inner.matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/g)) {
        const gap = inner.slice(last, s.index);
        if (words.length && /\s/.test(gap)) words[words.length - 1].sp = true;
        last = (s.index ?? 0) + s[0].length;
        const sa = attrs(s[1]);
        const b = parseClock(sa.begin);
        const e = parseClock(sa.end);
        const raw = decodeXml(s[2].replace(/<[^>]+>/g, ""));
        addSeg(words, raw, Number.isNaN(b) ? lb : b, Number.isNaN(e) ? le : e);
      }
      const plain = decodeXml(inner.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
      if (!words.length && !plain) { skipped++; continue; }
      const wb = words.length ? words[0].begin : NaN;
      const we = words.length ? Math.max(...words.map((w) => w.end)) : NaN;
      const begin = Number.isNaN(lb) ? wb : lb;
      const end = Number.isNaN(le) ? we : le;
      if (Number.isNaN(begin) || Number.isNaN(end)) { skipped++; continue; }
      lines.push({ begin, end, text: plain, words: words.filter((w) => !Number.isNaN(w.begin) && !Number.isNaN(w.end)) });
    }
    if (skipped) warnings.push(`${skipped} paragraph(s) skipped: missing begin or end time.`);
    if (!lines.length) return fail("No timed paragraphs found. Each <p> needs begin and end attributes.");
    const title = /<ttm:title[^>]*>([^<]*)</.exec(text)?.[1] ?? /<title[^>]*>([^<]*)</.exec(text)?.[1];
    const artist = /<ttm:agent[^>]*>[\s\S]*?<ttm:name[^>]*>([^<]*)</.exec(text)?.[1];
    return { ok: true, format: "ttml", doc: buildDoc(lines, { title: title ? decodeXml(title) : undefined, artist: artist ? decodeXml(artist) : undefined }), warnings };
  } catch (e) {
    return fail("Unexpected parser failure: " + (e instanceof Error ? e.message : String(e)));
  }
}

export function writeTtml(doc: Doc): string {
  const word = doc.timing === "word";
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(`<tt xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:lang="en" itunes:timing="${word ? "Word" : "Line"}">`);
  out.push("  <head>");
  out.push("    <metadata>");
  if (doc.title) out.push(`      <ttm:title>${encodeXml(doc.title)}</ttm:title>`);
  out.push("    </metadata>");
  out.push("  </head>");
  out.push(`  <body dur="${fmtClock(docEnd(doc))}">`);
  out.push(`    <div begin="${fmtClock(doc.lines[0]?.begin ?? 0)}" end="${fmtClock(docEnd(doc))}">`);
  doc.lines.forEach((l, i) => {
    const open = `      <p begin="${fmtClock(l.begin)}" end="${fmtClock(l.end)}" itunes:key="L${i + 1}">`;
    if (!l.words.length) {
      out.push(`${open}${encodeXml(l.text)}</p>`);
      return;
    }
    const spans = l.words.map((w, j) => `<span begin="${fmtClock(w.begin)}" end="${fmtClock(w.end)}">${encodeXml(w.text)}</span>${w.sp && j < l.words.length - 1 ? " " : ""}`).join("");
    out.push(`${open}${spans}</p>`);
  });
  out.push("    </div>");
  out.push("  </body>");
  out.push("</tt>");
  return out.join("\n") + "\n";
}
