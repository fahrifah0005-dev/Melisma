import { useEffect, useRef } from "react";
import { usePos } from "../state/store";

/** Decoded peaks only. Never drawn without a decoded file. Click to seek. */
export function Waveform({ peaks, duration, onSeek, height = 84 }: { peaks: Float32Array; duration: number; onSeek: (ms: number) => void; height?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const pos = usePos();

  useEffect(() => {
    const c = cv.current, w = wrap.current;
    if (!c || !w) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = w.clientWidth, H = height;
      c.width = Math.max(1, Math.floor(W * dpr)); c.height = Math.floor(H * dpr);
      const g = c.getContext("2d");
      if (!g) return;
      g.scale(dpr, dpr);
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#8d8676";
      const mid = H / 2;
      for (let x = 0; x < W; x++) {
        const a = Math.floor((x / W) * peaks.length), b = Math.max(a + 1, Math.floor(((x + 1) / W) * peaks.length));
        let m = 0;
        for (let i = a; i < b; i++) if (peaks[i] > m) m = peaks[i];
        const h = Math.max(1, m * (H - 8));
        g.fillRect(x, mid - h / 2, 1, h);
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(w);
    return () => ro.disconnect();
  }, [peaks, height]);

  const pct = duration ? Math.min(100, (pos / duration) * 100) : 0;
  return (
    <div ref={wrap} className="relative cursor-pointer border border-rule bg-ink-0" style={{ height, touchAction: "pan-y" }}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(((e.clientX - r.left) / r.width) * duration); }}
      role="slider" aria-label="Waveform, click to seek" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(pos)} tabIndex={0}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") onSeek(pos - 2000); if (e.key === "ArrowRight") onSeek(pos + 2000); }}>
      <canvas ref={cv} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-y-0 left-0 bg-accent/10" style={{ width: `${pct}%` }} />
      <div className="playhead" style={{ left: `${pct}%` }} />
    </div>
  );
}
