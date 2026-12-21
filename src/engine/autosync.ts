import { type Doc, type Word, reindex } from "./types";
import { countSyllables } from "./syllables";

export interface SyncOpts {
  /** 0..1, higher picks more onsets */
  sensitivity: number;
  minWordMs: number;
  gapMs: number;
}

export interface SyncReport {
  doc: Doc;
  mode: "weights" | "onsets";
  totalWords: number;
  snapped: number;
  coverage: number;
  onsetCount: number;
}

/** Spread words across each line window by syllable weight. A heuristic (estimasi). */
export function weightSpread(doc: Doc, opts: SyncOpts): Doc {
  const lines = doc.lines.map((l) => {
    const toks = l.words.length ? l.words.map((w) => w.text) : l.text.split(/\s+/).filter(Boolean);
    if (!toks.length) return l;
    const span = Math.max(1, l.end - l.begin);
    const weights = toks.map((t) => countSyllables(t) + (/[,;:.!?]$/.test(t) ? 0.5 : 0));
    const total = weights.reduce((a, b) => a + b, 0);
    let cursor = l.begin;
    const words: Word[] = toks.map((t, i) => {
      const slice = (span * weights[i]) / total;
      const begin = Math.round(cursor);
      const end = Math.round(Math.max(begin + opts.minWordMs, cursor + slice - opts.gapMs));
      cursor += slice;
      return { id: "", text: t, begin, end: Math.min(end, l.end > begin ? Math.max(l.end, begin + opts.minWordMs) : end), sp: true };
    });
    return { ...l, words };
  });
  return reindex({ ...doc, lines }, true);
}

/** Positive spectral-energy flux on log RMS. Returns onset times in ms. */
export function detectOnsets(samples: Float32Array, sampleRate: number, sensitivity: number): number[] {
  const frame = 1024;
  const hop = 256;
  const n = Math.max(0, Math.floor((samples.length - frame) / hop));
  if (n < 4) return [];
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const o = i * hop;
    for (let k = 0; k < frame; k += 2) s += samples[o + k] * samples[o + k];
    e[i] = Math.log(1e-6 + s / (frame / 2));
  }
  const flux = new Float32Array(n);
  for (let i = 2; i < n; i++) flux[i] = Math.max(0, e[i] - e[i - 2]);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += flux[i];
  mean /= n;
  let v = 0;
  for (let i = 0; i < n; i++) v += (flux[i] - mean) ** 2;
  const sd = Math.sqrt(v / n);
  const thr = mean + sd * (2.6 - 2.2 * Math.min(1, Math.max(0, sensitivity)));
  const minDist = Math.round((0.07 * sampleRate) / hop);
  const out: number[] = [];
  let lastIdx = -minDist;
  for (let i = 3; i < n - 3; i++) {
    if (flux[i] < thr) continue;
    let isMax = true;
    for (let k = -3; k <= 3; k++) if (flux[i + k] > flux[i]) { isMax = false; break; }
    if (!isMax || i - lastIdx < minDist) continue;
    out.push(Math.round(((i * hop + frame / 2) / sampleRate) * 1000));
    lastIdx = i;
  }
  return out;
}

export function snapToOnsets(doc: Doc, onsets: number[], opts: SyncOpts): SyncReport {
  let snapped = 0;
  let total = 0;
  const lines = doc.lines.map((l) => {
    const words = l.words.map((w) => ({ ...w }));
    words.forEach((w, j) => {
      total++;
      const dur = w.end - w.begin;
      const tol = Math.min(260, Math.max(70, dur * 0.45));
      let best = -1, bd = tol + 1;
      for (let k = 0; k < onsets.length; k++) {
        const d = Math.abs(onsets[k] - w.begin);
        if (d < bd) { bd = d; best = k; }
        if (onsets[k] > w.begin + tol) break;
      }
      if (best < 0) return;
      const t = onsets[best];
      const prev = words[j - 1];
      if (prev && t < prev.begin + opts.minWordMs) return;
      w.begin = t;
      w.end = Math.max(w.end, t + opts.minWordMs);
      if (prev) prev.end = Math.max(prev.begin + opts.minWordMs, Math.min(prev.end, t - opts.gapMs));
      snapped++;
    });
    return { ...l, words };
  });
  const out = reindex({ ...doc, lines }, true);
  return { doc: out, mode: "onsets", totalWords: total, snapped, coverage: total ? snapped / total : 0, onsetCount: onsets.length };
}
