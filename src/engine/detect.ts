import type { Format } from "./types";

export interface Detection {
  format: Format;
  confidence: number;
  reasons: string[];
}

/** Content sniffing. The file name is never consulted. */
export function detect(text: string): Detection {
  const t = text.replace(/^\uFEFF/, "");
  const reasons: string[] = [];
  if (!t.trim()) return { format: "unknown", confidence: 0, reasons: ["Input is empty."] };

  if (/<tt[\s>]/.test(t)) {
    let c = 0.6;
    reasons.push("Root element <tt> found.");
    if (/w3\.org\/ns\/ttml/.test(t)) { c += 0.2; reasons.push("TTML namespace declared."); }
    const ps = (t.match(/<p\b[^>]*\bbegin=/g) || []).length;
    if (ps) { c += 0.1; reasons.push(`${ps} paragraph(s) with begin attributes.`); }
    const sp = (t.match(/<span\b[^>]*\bbegin=/g) || []).length;
    if (sp) { c += 0.1; reasons.push(`${sp} span(s) with word timing.`); }
    return { format: "ttml", confidence: Math.min(0.99, c), reasons };
  }

  const rows = t.split(/\r?\n/).filter((l) => l.trim());
  const yrcLines = rows.filter((l) => /^\[\d+,\d+\]/.test(l)).length;
  if (yrcLines) {
    const tuples = (t.match(/\(\d+,\d+,-?\d+\)/g) || []).length;
    reasons.push(`${yrcLines} line(s) start with [start,duration].`);
    if (tuples) reasons.push(`${tuples} word tuple(s) of the form (start,duration,flag).`);
    return { format: "yrc", confidence: tuples ? 0.97 : 0.7, reasons };
  }

  const dlg = rows.filter((l) => /^Dialogue:/i.test(l)).length;
  const hasInfo = /^\[Script Info\]/im.test(t);
  if (dlg || hasInfo) {
    let c = 0.5;
    if (hasInfo) { c += 0.2; reasons.push("[Script Info] section present."); }
    if (dlg) { c += 0.15; reasons.push(`${dlg} Dialogue line(s).`); }
    const k = (t.match(/\\k[fo]?\d+/g) || []).length;
    if (k) { c += 0.14; reasons.push(`${k} \\k karaoke tag(s).`); } else reasons.push("No \\k tags: line-level only.");
    return { format: "ass", confidence: Math.min(0.99, c), reasons };
  }

  const stamped = rows.filter((l) => /^\s*\[\d+:\d+(?:[.:]\d+)?\]/.test(l)).length;
  if (stamped) {
    const inline = rows.filter((l) => /<\d+:\d+(?:[.:]\d+)?>/.test(l)).length;
    reasons.push(`${stamped} line(s) start with [mm:ss.xx].`);
    if (inline) {
      reasons.push(`${inline} line(s) carry inline <mm:ss.xx> word stamps.`);
      return { format: "elrc", confidence: Math.min(0.98, 0.75 + (inline / stamped) * 0.23), reasons };
    }
    return { format: "lrc", confidence: Math.min(0.97, 0.6 + (stamped / rows.length) * 0.37), reasons };
  }

  return { format: "unknown", confidence: 0, reasons: ["No TTML root, LRC stamps, YRC tuples or ASS sections found."] };
}
