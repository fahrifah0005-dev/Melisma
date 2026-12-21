import { type Doc, type Line, type Word, reindex } from "./types";

export interface Sel { l: number; w: number }
export type NudgeScope = "selection" | "line" | "toEnd";

const cp = (doc: Doc): Doc => ({ ...doc, lines: doc.lines.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w })) })) });
const fin = (doc: Doc) => reindex(doc);

export function setWord(doc: Doc, l: number, w: number, patch: Partial<Word>): Doc {
  const d = cp(doc);
  const t = d.lines[l]?.words[w];
  if (!t) return doc;
  Object.assign(t, patch);
  if (t.end < t.begin) t.end = t.begin;
  return fin(d);
}

export function nudge(doc: Doc, sel: Sel[], delta: number, scope: NudgeScope): Doc {
  if (!sel.length) return doc;
  const d = cp(doc);
  const hit = new Set<string>();
  const first = [...sel].sort((a, b) => a.l - b.l || a.w - b.w)[0];
  d.lines.forEach((ln, i) =>
    ln.words.forEach((_, j) => {
      const inSel = sel.some((s) => s.l === i && s.w === j);
      const inLine = sel.some((s) => s.l === i);
      const toEnd = i > first.l || (i === first.l && j >= first.w);
      if (scope === "selection" ? inSel : scope === "line" ? inLine : toEnd) hit.add(`${i}_${j}`);
    }),
  );
  d.lines.forEach((ln, i) =>
    ln.words.forEach((w, j) => {
      if (!hit.has(`${i}_${j}`)) return;
      const dur = w.end - w.begin;
      w.begin = Math.max(0, w.begin + delta);
      w.end = w.begin + dur;
    }),
  );
  return fin(d);
}

export function deleteWord(doc: Doc, l: number, w: number): Doc {
  const d = cp(doc);
  const ln = d.lines[l];
  if (!ln?.words[w]) return doc;
  ln.words.splice(w, 1);
  if (!ln.words.length) d.lines.splice(l, 1);
  return fin(d);
}

export function splitLine(doc: Doc, l: number, w: number): Doc {
  const ln = doc.lines[l];
  if (!ln || w <= 0 || w >= ln.words.length) return doc;
  const d = cp(doc);
  const a = d.lines[l].words.slice(0, w);
  const b = d.lines[l].words.slice(w);
  const mk = (ws: Word[]): Line => ({ id: "", begin: ws[0].begin, end: ws[ws.length - 1].end, text: "", words: ws });
  d.lines.splice(l, 1, mk(a), mk(b));
  return fin(d);
}

export function joinPrev(doc: Doc, l: number): Doc {
  if (l <= 0 || !doc.lines[l]) return doc;
  const d = cp(doc);
  const prev = d.lines[l - 1];
  const cur = d.lines[l];
  if (!prev.words.length && !cur.words.length) {
    prev.text = `${prev.text} ${cur.text}`.trim();
    prev.end = cur.end;
  } else {
    prev.words = [...prev.words, ...cur.words];
  }
  d.lines.splice(l, 1);
  return fin(d);
}

/** Split a word in two inside the parent window. Children never exceed the parent. */
export function splitWord(doc: Doc, l: number, w: number, atMs?: number): Doc {
  const t = doc.lines[l]?.words[w];
  if (!t || t.text.length < 2) return doc;
  const d = cp(doc);
  const parent = d.lines[l].words[w];
  const cut = Math.ceil(parent.text.length / 2);
  const mid = atMs !== undefined && atMs > parent.begin && atMs < parent.end ? atMs : Math.round((parent.begin + parent.end) / 2);
  const a: Word = { ...parent, text: parent.text.slice(0, cut), end: mid, sp: false };
  const b: Word = { ...parent, text: parent.text.slice(cut), begin: mid, verified: false };
  d.lines[l].words.splice(w, 1, a, b);
  return fin(d);
}

export function autoSplit(doc: Doc, maxWords = 8): Doc {
  let d = cp(doc);
  let guard = 0;
  for (let i = 0; i < d.lines.length && guard < 500; i++, guard++) {
    const ws = d.lines[i].words;
    if (ws.length <= maxWords) continue;
    const mid = ws.length / 2;
    let best = Math.round(mid);
    let bestScore = Infinity;
    for (let k = 2; k <= ws.length - 2; k++) {
      const punct = /[,;:.!?)]$/.test(ws[k - 1].text) ? 0 : 3;
      const score = Math.abs(k - mid) + punct;
      if (score < bestScore) { bestScore = score; best = k; }
    }
    d = splitLine(d, i, best);
    i--;
  }
  return d;
}

export function repairOverlaps(doc: Doc): Doc {
  const d = cp(doc);
  d.lines.forEach((ln) => {
    ln.words.forEach((w, j) => {
      const nx = ln.words[j + 1];
      if (nx && w.end > nx.begin && nx.begin >= w.begin) w.end = nx.begin;
    });
  });
  return fin(d);
}

export function tightenGaps(doc: Doc, minGap = 400, keep = 40): Doc {
  const d = cp(doc);
  d.lines.forEach((ln) => {
    ln.words.forEach((w, j) => {
      const nx = ln.words[j + 1];
      if (nx && nx.begin - w.end > minGap) w.end = nx.begin - keep;
    });
  });
  return fin(d);
}

/** Monotonicity repair: a word that begins before the previous one is pulled to the previous begin. */
export function repairMonotonic(doc: Doc): Doc {
  const d = cp(doc);
  d.lines.forEach((ln) => {
    ln.words.forEach((w, j) => {
      const p = ln.words[j - 1];
      if (p && w.begin < p.begin) { const dur = w.end - w.begin; w.begin = p.begin; w.end = w.begin + dur; }
    });
  });
  return fin(d);
}

function nearest(onsets: number[], t: number, tol: number): number | null {
  let best: number | null = null;
  let bd = tol + 1;
  for (const o of onsets) {
    const dd = Math.abs(o - t);
    if (dd < bd) { bd = dd; best = o; }
    if (o > t + tol) break;
  }
  return best;
}

export function snapWord(doc: Doc, l: number, w: number, onsets: number[], tol = 160): { doc: Doc; moved: boolean } {
  const t = doc.lines[l]?.words[w];
  if (!t) return { doc, moved: false };
  const o = nearest(onsets, t.begin, tol);
  if (o === null || o === t.begin) return { doc, moved: false };
  const d = cp(doc);
  const x = d.lines[l].words[w];
  const prev = d.lines[l].words[w - 1];
  x.begin = o;
  if (x.end <= x.begin) x.end = x.begin + 60;
  if (prev && prev.end > x.begin) prev.end = Math.max(prev.begin, x.begin);
  return { doc: fin(d), moved: true };
}

export function snapLine(doc: Doc, l: number, onsets: number[], tol = 160): { doc: Doc; count: number } {
  let d = doc;
  let count = 0;
  (doc.lines[l]?.words ?? []).forEach((_, j) => {
    const r = snapWord(d, l, j, onsets, tol);
    d = r.doc;
    if (r.moved) count++;
  });
  return { doc: d, count };
}

export function applyGlobalOffset(doc: Doc, ms: number): Doc {
  const d = cp(doc);
  d.lines.forEach((ln) => {
    ln.begin = Math.max(0, ln.begin + ms);
    ln.end = Math.max(0, ln.end + ms);
    ln.words.forEach((w) => { w.begin = Math.max(0, w.begin + ms); w.end = Math.max(0, w.end + ms); });
  });
  return reindex(d, true);
}

export interface DiffEntry { l: number; w: number; text: string; dBegin: number; dEnd: number }
export function diffDocs(a: Doc, b: Doc): DiffEntry[] {
  const out: DiffEntry[] = [];
  if (a.lines.length !== b.lines.length || a.lines.some((l, i) => l.words.length !== b.lines[i].words.length)) return out;
  a.lines.forEach((l, i) => l.words.forEach((w, j) => {
    const o = b.lines[i].words[j];
    if (o.begin !== w.begin || o.end !== w.end || o.text !== w.text) out.push({ l: i, w: j, text: w.text, dBegin: w.begin - o.begin, dEnd: w.end - o.end });
  }));
  return out;
}

export function structureChanged(a: Doc, b: Doc): boolean {
  return a.lines.length !== b.lines.length || a.lines.some((l, i) => l.words.length !== b.lines[i].words.length);
}
