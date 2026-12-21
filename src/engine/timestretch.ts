/** Waveform-similarity overlap-add (WSOLA). Mono, pitch preserved. */
export function wsola(x: Float32Array, stretch: number): Float32Array {
  const N = 1024;
  const Hs = 256;
  const tol = 128;
  const Ha = Hs / stretch;
  const xp = new Float32Array(x.length + N * 2 + tol);
  xp.set(x, 0);
  const outLen = Math.floor(x.length * stretch);
  const y = new Float32Array(outLen + N);
  const norm = new Float32Array(outLen + N);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const cmpLen = 512;
  let prev = 0;
  for (let k = 0, o = 0; o < outLen; k++, o += Hs) {
    const nominal = Math.round(k * Ha);
    if (nominal > x.length) break;
    let pos = nominal;
    if (k > 0) {
      const target = prev + Hs;
      let best = -Infinity;
      for (let c = Math.max(0, nominal - tol); c <= nominal + tol; c += 2) {
        let s = 0;
        for (let i = 0; i < cmpLen; i += 4) s += xp[c + i] * xp[target + i];
        if (s > best) { best = s; pos = c; }
      }
    }
    for (let i = 0; i < N; i++) {
      y[o + i] += xp[pos + i] * win[i];
      norm[o + i] += win[i];
    }
    prev = pos;
  }
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) out[i] = norm[i] > 1e-3 ? y[i] / norm[i] : 0;
  return out;
}

/** Two-stage cascade: 2x then 2x gives 4x. */
export function slow4x(x: Float32Array): Float32Array {
  return wsola(wsola(x, 2), 2);
}

export const MAX_WINDOW_MS = 8000;

/** Window for a word: start - 0.6 s to end + 0.9 s, bounded to 8 s. */
export function wordWindow(begin: number, end: number, durationMs: number): { from: number; to: number } {
  const from = Math.max(0, begin - 600);
  let to = Math.min(durationMs, end + 900);
  if (to - from > MAX_WINDOW_MS) to = from + MAX_WINDOW_MS;
  return { from, to };
}

export function playheadWindow(pos: number, durationMs: number): { from: number; to: number } {
  const from = Math.max(0, pos - 600);
  const to = Math.min(durationMs, from + 3000);
  return { from, to };
}

export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length;
  return out;
}

export function peaksOf(mono: Float32Array, buckets: number): Float32Array {
  const out = new Float32Array(buckets);
  const step = mono.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let m = 0;
    const s = Math.floor(b * step);
    const e = Math.min(mono.length, Math.floor((b + 1) * step));
    const stride = Math.max(1, Math.floor((e - s) / 64));
    for (let i = s; i < e; i += stride) { const a = Math.abs(mono[i]); if (a > m) m = a; }
    out[b] = m;
  }
  return out;
}
