import { type Doc, type Format, type ParseResult, type Word, emptyDoc } from "./types";
import { fmtLrc, stampToMs } from "./timefmt";
import { addSeg, buildDoc } from "./seg";

const STAMP = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g;
const INLINE = /<(\d+):(\d+)(?:[.:](\d+))?>/g;
const META = /^\[(ti|ar|al|au|by|offset|length|re|ve|tool):(.*)\]\s*$/i;

interface Raw { begin: number; rest: string }

export function parseLrc(text: string): ParseResult {
  const fail = (error: string): ParseResult => ({ ok: false, format: "lrc", doc: emptyDoc(), warnings: [], error });
  try {
    const raws: Raw[] = [];
    const meta: Record<string, string> = {};
    for (const ln of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const mm = META.exec(ln.trim());
      if (mm) { meta[mm[1].toLowerCase()] = mm[2].trim(); continue; }
      const stamps = [...ln.matchAll(new RegExp(STAMP.source, "g"))];
      if (!stamps.length || stamps[0].index !== ln.search(/\S/)) continue;
      // only leading, contiguous stamps count as line stamps
      let k = 0, pos = stamps[0].index!;
      while (k < stamps.length && stamps[k].index === pos) { pos += stamps[k][0].length; k++; }
      const rest = ln.slice(pos);
      for (let i = 0; i < k; i++) raws.push({ begin: stampToMs(stamps[i][1], stamps[i][2], stamps[i][3]), rest });
    }
    if (!raws.length) return fail("No timestamp lines found. LRC lines look like [mm:ss.xx]text.");
    raws.sort((a, b) => a.begin - b.begin);
    const warnings: string[] = [];
    const off = meta.offset ? parseInt(meta.offset, 10) : 0;
    if (off) warnings.push(`File declares [offset:${off}]. Offset is not applied automatically; use the offset field if needed.`);
    let anyWord = false;
    const lines = raws.map((r, i) => {
      const nextBegin = i + 1 < raws.length ? raws[i + 1].begin : r.begin + 4000;
      const words: Word[] = [];
      let plain = r.rest.trim();
      if (new RegExp(INLINE.source).test(r.rest)) {
        const ents: Array<{ t: number; s: string }> = [];
        const parts = [...r.rest.matchAll(new RegExp(INLINE.source, "g"))];
        parts.forEach((p, j) => {
          const from = p.index! + p[0].length;
          const to = j + 1 < parts.length ? parts[j + 1].index! : r.rest.length;
          ents.push({ t: stampToMs(p[1], p[2], p[3]), s: r.rest.slice(from, to) });
        });
        ents.forEach((en, j) => {
          if (!en.s.trim()) { if (words.length && j > 0 && !words[words.length - 1].end) words[words.length - 1].end = en.t; return; }
          const next = ents[j + 1];
          addSeg(words, en.s, en.t, next ? next.t : nextBegin);
        });
        plain = words.map((w) => w.text).join(" ");
        anyWord = true;
      }
      const end = words.length ? words[words.length - 1].end : nextBegin;
      return { begin: r.begin, end, text: plain, words };
    });
    warnings.push("End of the last line is estimated (begin + 4 s) when no closing stamp exists: LRC has no end times.");
    return { ok: true, format: anyWord ? "elrc" : "lrc", doc: buildDoc(lines, { title: meta.ti, artist: meta.ar }), warnings };
  } catch (e) {
    return fail("Unexpected parser failure: " + (e instanceof Error ? e.message : String(e)));
  }
}

export function writeLrc(doc: Doc): string {
  const head: string[] = [];
  if (doc.title) head.push(`[ti:${doc.title}]`);
  if (doc.artist) head.push(`[ar:${doc.artist}]`);
  const body = doc.lines.map((l) => `[${fmtLrc(l.begin)}]${l.text}`);
  return [...head, ...body].join("\n") + "\n";
}

export function writeElrc(doc: Doc): string {
  const head: string[] = [];
  if (doc.title) head.push(`[ti:${doc.title}]`);
  if (doc.artist) head.push(`[ar:${doc.artist}]`);
  const body = doc.lines.map((l) => {
    if (!l.words.length) return `[${fmtLrc(l.begin)}]${l.text}`;
    const ws = l.words.map((w, j) => `<${fmtLrc(w.begin)}>${w.text}${w.sp && j < l.words.length - 1 ? " " : ""}`).join("");
    return `[${fmtLrc(l.begin)}]${ws}<${fmtLrc(l.words[l.words.length - 1].end)}>`;
  });
  return [...head, ...body].join("\n") + "\n";
}

export type LrcFormat = Extract<Format, "lrc" | "elrc">;
