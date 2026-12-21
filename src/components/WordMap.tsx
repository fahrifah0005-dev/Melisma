import { useMemo } from "react";
import type { Doc } from "../engine/types";
import { docEnd } from "../engine/types";
import { fmtClock } from "../engine/timefmt";
import { usePos } from "../state/store";
import { cn } from "../utils/cn";

/** Every word as a bar on one real time axis. No synthetic data: widths are word begin/end from the document. */
export function WordMap({ doc, total, onSeek, activeLine }: { doc: Doc; total?: number; onSeek: (ms: number) => void; activeLine?: number }) {
  const pos = usePos();
  const end = Math.max(1000, total ?? docEnd(doc) + 1000);
  const ticks = useMemo(() => {
    const step = end > 240000 ? 30000 : end > 90000 ? 15000 : 10000;
    const out: number[] = [];
    for (let t = 0; t <= end; t += step) out.push(t);
    return out;
  }, [end]);
  const pct = (ms: number) => `${(ms / end) * 100}%`;
  return (
    <div className="min-w-0">
      <div className="flex">
        <div className="w-[52px] shrink-0 sm:w-[72px]" />
        <div className="relative h-6 flex-1 border-b border-rule-2">
          {ticks.map((t) => (
            <span key={t} className="mono absolute top-0 h-full border-l border-rule-2 pl-1 text-[10px] leading-6 text-paper-3" style={{ left: pct(t) }}>
              {Math.round(t / 1000)}s
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        {doc.lines.map((l, i) => (
          <div key={l.id} className={cn("tick-row flex h-[26px] cursor-pointer items-stretch hover:bg-ink-2", activeLine === i && "bg-ink-2")}
            onClick={() => onSeek(l.begin)} role="button" tabIndex={-1} aria-label={`Seek to line ${i + 1}: ${l.text}`}>
            <div className="mono flex w-[52px] shrink-0 items-center justify-between pr-2 text-[10px] text-paper-3 sm:w-[72px]">
              <span>{String(i + 1).padStart(2, "0")}</span>
              <span className="hidden sm:inline">{fmtClock(l.begin).slice(0, -4)}</span>
            </div>
            <div className="relative flex-1">
              {l.words.length === 0 && <div className="wbar" style={{ left: pct(l.begin), width: `calc(${pct(l.end - l.begin)})` }} />}
              {l.words.map((w) => {
                const on = pos >= w.begin && pos < w.end;
                const past = pos >= w.end;
                return (
                  <div key={w.id} className={cn("wbar", on && "wbar-on")} title={`${w.text} | ${fmtClock(w.begin)} to ${fmtClock(w.end)}`}
                    style={{ left: pct(w.begin), width: pct(Math.max(30, w.end - w.begin)), opacity: on ? 1 : past ? 0.85 : 0.4, background: past && !on ? "var(--color-paper)" : undefined }} />
                );
              })}
            </div>
          </div>
        ))}
        <div className="pointer-events-none absolute bottom-0 right-0 top-0 left-[52px] sm:left-[72px]">
          <div className="playhead" style={{ left: pct(Math.min(pos, end)) }} />
        </div>
      </div>
    </div>
  );
}
