import { type Doc, reindex } from "./types";

export interface WWord { text: string; begin: number; end: number }

/** Accepts whisper.cpp JSON (transcription[].tokens[]) and word-level JSON with start/end seconds. Never throws. */
export function parseWhisperJson(text: string): { ok: boolean; words: WWord[]; error?: string } {
  try {
    const j = JSON.parse(text);
    const words: WWord[] = [];
    const push = (t: unknown, b: number, e: number) => {
      const s = String(t ?? "");
      if (!s.trim() || /^\[.*\]$/.test(s.trim()) || /^<\|.*\|>$/.test(s.trim())) return;
      if (Number.isFinite(b) && Number.isFinite(e)) words.push({ text: s, begin: Math.round(b), end: Math.round(e) });
    };
    if (Array.isArray(j?.transcription)) {
      for (const seg of j.transcription) {
        const toks = Array.isArray(seg.tokens) ? seg.tokens : [];
        let cur: WWord | null = null;
        for (const tk of toks) {
          const t = String(tk.text ?? "");
          if (/^\[_.*_\]$/.test(t.trim()) || /^<\|.*\|>$/.test(t.trim()) || !t.trim()) continue;
          const b = tk.offsets?.from, e = tk.offsets?.to;
          if (!Number.isFinite(b) || !Number.isFinite(e)) continue;
          if (cur && !/^\s/.test(t) && !/^[,.!?;:]$/.test(t.trim())) { cur.text += t; cur.end = e; }
          else if (cur && /^[,.!?;:]$/.test(t.trim())) { cur.text += t.trim(); }
          else { if (cur) words.push(cur); cur = { text: t, begin: b, end: e }; }
        }
        if (cur) words.push(cur);
      }
    } else {
      const segs = Array.isArray(j?.segments) ? j.segments : [];
      for (const s of segs) for (const w of s.words ?? []) push(w.word ?? w.text, (w.start ?? w.begin) * 1000, (w.end ?? w.stop) * 1000);
      if (!words.length && Array.isArray(j?.words)) for (const w of j.words) push(w.word ?? w.text, w.start * 1000, w.end * 1000);
    }
    if (!words.length) return { ok: false, words, error: "No word timing found. Export from whisper.cpp with --output-json-full, or use word timestamps." };
    return { ok: true, words: words.map((w) => ({ ...w, text: w.text.trim() })) };
  } catch (e) {
    return { ok: false, words: [], error: "Not valid JSON: " + (e instanceof Error ? e.message : String(e)) + ". Paste the whole file." };
  }
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

export function alignWhisper(doc: Doc, ww: WWord[]): { doc: Doc; matched: number; total: number } {
  let j = 0;
  let matched = 0;
  let total = 0;
  const lines = doc.lines.map((l) => ({ ...l, words: l.words.length ? l.words.map((w) => ({ ...w })) : l.text.split(/\s+/).filter(Boolean).map((t) => ({ id: "", text: t, begin: l.begin, end: l.end, sp: true })) }));
  const flat = lines.flatMap((l, li) => l.words.map((w, wi) => ({ li, wi, w })));
  const hit: boolean[] = new Array(flat.length).fill(false);
  flat.forEach((f, idx) => {
    total++;
    const n = norm(f.w.text);
    if (!n) return;
    for (let k = j; k < Math.min(ww.length, j + 8); k++) {
      const m = norm(ww[k].text);
      if (m === n || (n.length > 3 && m.length > 3 && (m.startsWith(n) || n.startsWith(m)))) {
        f.w.begin = ww[k].begin;
        f.w.end = ww[k].end;
        hit[idx] = true;
        matched++;
        j = k + 1;
        break;
      }
    }
  });
  // interpolate unmatched words between matched neighbours
  let i = 0;
  while (i < flat.length) {
    if (hit[i]) { i++; continue; }
    let k = i;
    while (k < flat.length && !hit[k]) k++;
    const left = i > 0 ? flat[i - 1].w.end : flat[i].w.begin;
    const right = k < flat.length ? flat[k].w.begin : left + (k - i) * 300;
    const span = Math.max(40 * (k - i), right - left);
    for (let q = i; q < k; q++) {
      const b = left + (span * (q - i)) / (k - i);
      const e = left + (span * (q - i + 1)) / (k - i) - 20;
      flat[q].w.begin = Math.round(b);
      flat[q].w.end = Math.round(Math.max(b + 40, e));
    }
    i = k;
  }
  return { doc: reindex({ ...doc, lines }), matched, total };
}
