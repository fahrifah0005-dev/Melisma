import { type Doc, type ParseResult, type Word, emptyDoc } from "./types";
import { fmtAss } from "./timefmt";
import { addSeg, buildDoc } from "./seg";

function parseAssTime(s: string): number {
  const m = /^(\d+):(\d+):(\d+)[.:](\d+)$/.exec(s.trim());
  if (!m) return NaN;
  return (parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10)) * 1000 + Math.round(parseFloat("0." + m[4]) * 1000);
}

export function parseAss(text: string): ParseResult {
  const fail = (error: string): ParseResult => ({ ok: false, format: "ass", doc: emptyDoc(), warnings: [], error });
  try {
    const lines: Parameters<typeof buildDoc>[0] = [];
    const title = /^Title:\s*(.*)$/m.exec(text)?.[1]?.trim();
    let noK = 0;
    for (const ln of text.split(/\r?\n/)) {
      if (!/^Dialogue:/i.test(ln)) continue;
      const f = ln.replace(/^Dialogue:\s*/i, "").split(",");
      if (f.length < 10) continue;
      const begin = parseAssTime(f[1]);
      const end = parseAssTime(f[2]);
      if (Number.isNaN(begin) || Number.isNaN(end)) continue;
      const body = f.slice(9).join(",");
      const words: Word[] = [];
      let cursor = begin;
      let any = false;
      for (const seg of body.matchAll(/\{([^}]*)\}([^{]*)/g)) {
        const k = /\\k[fo]?(\d+)/.exec(seg[1]);
        if (!k) { if (seg[2]) addSeg(words, seg[2], cursor, cursor); continue; }
        any = true;
        const dur = parseInt(k[1], 10) * 10;
        addSeg(words, seg[2].replace(/\\N/g, " "), cursor, cursor + dur);
        cursor += dur;
      }
      const plain = body.replace(/\{[^}]*\}/g, "").replace(/\\N/g, " ").replace(/\s+/g, " ").trim();
      if (!any) noK++;
      lines.push({ begin, end, text: plain, words: any ? words : [] });
    }
    if (!lines.length) return fail("No Dialogue lines found. ASS lines start with Dialogue: and carry {\\k} tags for karaoke.");
    const warnings = noK ? [`${noK} dialogue line(s) have no \\k tags and are line-level only.`] : [];
    return { ok: true, format: "ass", doc: buildDoc(lines, { title }), warnings };
  } catch (e) {
    return fail("Unexpected parser failure: " + (e instanceof Error ? e.message : String(e)));
  }
}

export function writeAss(doc: Doc): string {
  const head = [
    "[Script Info]",
    `Title: ${doc.title ?? "Melisma export"}`,
    "ScriptType: v4.00+",
    "PlayResX: 1280",
    "PlayResY: 720",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,Arial,48,&H00F0F0F0,&H003A5AEA,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,40,40,40,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const ev = doc.lines.map((l) => {
    let body = l.text;
    if (l.words.length) {
      let cursor = l.begin;
      body = l.words
        .map((w, j) => {
          const gap = Math.max(0, Math.round((w.begin - cursor) / 10));
          const dur = Math.max(0, Math.round((w.end - w.begin) / 10));
          cursor = w.end;
          return `${gap ? `{\\k${gap}}` : ""}{\\k${dur}}${w.text}${w.sp && j < l.words.length - 1 ? " " : ""}`;
        })
        .join("");
    }
    return `Dialogue: 0,${fmtAss(l.begin)},${fmtAss(l.end)},Default,,0,0,0,,${body}`;
  });
  return [...head, ...ev].join("\n") + "\n";
}
