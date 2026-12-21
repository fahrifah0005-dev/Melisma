function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = i + k + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

export interface Spectrogram { cols: number; bins: number; colsPerSec: number; data: Uint8Array }

/** Log-magnitude spectrogram of a mono signal, up to roughly 10 kHz, limited to 8 minutes. */
export function spectrogram(x: Float32Array, sampleRate: number, colsPerSec = 40, bins = 96): Spectrogram {
  const N = 1024;
  const hop = Math.round(sampleRate / colsPerSec);
  const maxSamples = Math.min(x.length, sampleRate * 480);
  const cols = Math.max(1, Math.floor((maxSamples - N) / hop));
  const data = new Uint8Array(cols * bins);
  const re = new Float32Array(N), im = new Float32Array(N);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const maxBin = Math.min(N / 2, Math.floor((10000 / sampleRate) * N));
  const per = maxBin / bins;
  for (let c = 0; c < cols; c++) {
    const o = c * hop;
    for (let i = 0; i < N; i++) { re[i] = (x[o + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < bins; b++) {
      let s = 0;
      const a = Math.floor(b * per), e = Math.max(a + 1, Math.floor((b + 1) * per));
      for (let k = a; k < e; k++) s += Math.hypot(re[k], im[k]);
      const db = 20 * Math.log10(1e-7 + s / (e - a) / N);
      data[c * bins + (bins - 1 - b)] = Math.max(0, Math.min(255, Math.round(((db + 90) / 70) * 255)));
    }
  }
  return { cols, bins, colsPerSec, data };
}
