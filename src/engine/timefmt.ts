const pad = (n: number, w = 2) => String(Math.trunc(Math.abs(n))).padStart(w, "0");

/** m:ss.mmm for display and TTML */
export function fmtClock(ms: number): string {
  const neg = ms < 0;
  const t = Math.max(0, Math.round(Math.abs(ms)));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const r = t % 1000;
  return `${neg ? "-" : ""}${m}:${pad(s)}.${pad(r, 3)}`;
}

/** mm:ss.xx for LRC (centiseconds, truncated to nearest) */
export function fmtLrc(ms: number): string {
  const t = Math.max(0, Math.round(ms / 10));
  const m = Math.floor(t / 6000);
  const s = Math.floor((t % 6000) / 100);
  return `${pad(m)}:${pad(s)}.${pad(t % 100)}`;
}

/** H:MM:SS.cc for ASS */
export function fmtAss(ms: number): string {
  const t = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(t / 360000);
  const m = Math.floor((t % 360000) / 6000);
  const s = Math.floor((t % 6000) / 100);
  return `${h}:${pad(m)}:${pad(s)}.${pad(t % 100)}`;
}

/** Parse minutes, seconds, optional fraction digits into ms */
export function stampToMs(min: string, sec: string, frac?: string): number {
  const f = frac ? Math.round(parseFloat("0." + frac) * 1000) : 0;
  return parseInt(min, 10) * 60000 + parseInt(sec, 10) * 1000 + f;
}

/** Parse TTML-style clock values: HH:MM:SS.mmm, MM:SS.mmm, SS.mmm, 12.5s, 300ms. Returns NaN on failure. */
export function parseClock(v: string | undefined): number {
  if (!v) return NaN;
  const s = v.trim();
  let m = /^(\d+(?:\.\d+)?)ms$/.exec(s);
  if (m) return Math.round(parseFloat(m[1]));
  m = /^(\d+(?:\.\d+)?)s$/.exec(s);
  if (m) return Math.round(parseFloat(m[1]) * 1000);
  const parts = s.split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return NaN;
  let total = 0;
  for (const p of parts) total = total * 60 + parseFloat(p);
  return Math.round(total * 1000);
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
