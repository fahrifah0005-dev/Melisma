import { useMemo } from "react";
import { useStore, usePos, ROUTES, type Route } from "../state/store";
import { NAV } from "../components/Shell";
import { Panel, Stat, Tag, Notice } from "../components/ui";
import { WordMap } from "../components/WordMap";
import { IconPause, IconPlay } from "../components/Icons";
import { countSyllables, median } from "../engine/syllables";
import { validate, summarize } from "../engine/validate";
import { fmtClock } from "../engine/timefmt";
import { cn } from "../utils/cn";

const MODULES: Record<Route, { line: string; tags: Array<["net" | "est" | "plain", string]> }> = {
  studio: { line: "This page. Real data from the loaded project.", tags: [] },
  konverter: { line: "Drop or paste TTML, LRC, eLRC, YRC or ASS. Format is sniffed from content, never from the file name.", tags: [["plain", "local"]] },
  autosync: { line: "Estimate word timing from line times, by syllable weight or by onsets in your audio.", tags: [["est", "estimasi"]] },
  ai: { line: "Forced CTC alignment of your own lyrics, run on-device.", tags: [["plain", "not in this build"]] },
  whisper: { line: "Align whisper.cpp token JSON to your document. Best path for non-English and held vowels.", tags: [["plain", "local"]] },
  lyrics: { line: "Search LRCLIB for synced lyrics. The only feature that needs the network.", tags: [["net", "network"]] },
  preview: { line: "Karaoke stage with 17 reveal styles, waveform, Mode Edit and Super lambat.", tags: [["plain", "local"]] },
  editor: { line: "Per-word timeline: tap, drag edges, snap to onsets, verify, undo.", tags: [["plain", "local"]] },
  validator: { line: "Find overlaps, zero-length words and gaps. Safe autofix never moves a word start.", tags: [["plain", "local"]] },
};

export function Studio() {
  const { doc, name, playing, toggle, seek, go, audio, duration } = useStore();
  const pos = usePos();

  const stats = useMemo(() => {
    const words = doc.lines.flatMap((l) => l.words);
    const durs = words.map((w) => w.end - w.begin);
    const longest = words.reduce((a, w) => (w.end - w.begin > a.end - a.begin ? w : a), words[0] ?? { text: "-", begin: 0, end: 0, id: "", sp: true });
    return {
      lines: doc.lines.length,
      words: words.length,
      syl: words.reduce((n, w) => n + countSyllables(w.text), 0),
      med: median(durs),
      longest,
      issues: summarize(validate(doc)),
    };
  }, [doc]);

  let active = -1;
  doc.lines.forEach((l, i) => { if (l.begin <= pos) active = i; });
  const focus = Math.max(0, active);
  const line = doc.lines[focus];
  const lineSpan = line ? Math.max(1, line.end - line.begin) : 1;

  return (
    <div className="mx-auto max-w-[1180px]">
      <section className="ruled mb-6 border border-rule bg-ink-1 px-5 py-8 sm:px-8 sm:py-10">
        <div className="eyebrow mb-4">Studio | word-level karaoke timing, offline-first</div>
        <h1 className="display m-0 max-w-[16ch] text-[clamp(44px,8vw,92px)] font-light leading-[0.98] tracking-[-0.025em]">
          Every word gets its <em className="font-normal italic text-accent">own</em> time.
        </h1>
        <p className="mb-0 mt-5 max-w-[60ch] text-[15px] leading-relaxed text-paper-2">
          Melisma aligns lyrics to audio word by word, on this machine. Drop a TTML, LRC, eLRC, YRC or ASS file, check it, align it, and export it to any of them. Unreleased audio is never uploaded.
        </p>
        <p className="mb-0 mt-2 max-w-[60ch] text-[13px] leading-relaxed text-paper-3">Tarik berkas ke Konverter, atau muat contoh di bawah. Semua berjalan di peramban Anda.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => go("konverter")}>Open a file</button>
          <button className="btn" onClick={() => go("preview")}>Open stage</button>
          <button className="btn" onClick={() => go("editor")}>Open editor</button>
        </div>
      </section>

      <Panel className="mb-6" title={<>Line under the playhead | line {line ? focus + 1 : 0} of {doc.lines.length}</>}
        right={<>
          <Tag>{audio ? `audio clock: ${audio.name}` : "demo clock, sintetis"}</Tag>
          <button className="btn btn-sm" onClick={() => seek(0)}>Restart</button>
          <button className="btn btn-sm btn-primary" onClick={toggle} aria-label={playing ? "Pause demo" : "Play demo"}>{playing ? <IconPause /> : <IconPlay />}{playing ? "Pause" : "Play demo"}</button>
        </>} bodyClass="px-5 py-6 sm:px-8">
        {line ? (
          <>
            <p className="display m-0 text-[clamp(26px,4.4vw,52px)] font-light leading-[1.12] tracking-[-0.01em]" aria-live="off">
              {line.words.map((w) => (
                <span key={w.id} className={cn("mr-[0.28em] inline-block transition-colors duration-150", pos >= w.end ? "text-paper" : pos >= w.begin ? "text-accent" : "text-paper-3")}>{w.text}</span>
              ))}
            </p>
            <div className="relative mt-6 h-[54px] border-y border-rule bg-ink-0">
              {line.words.map((w) => {
                const p = Math.min(1, Math.max(0, (pos - w.begin) / Math.max(1, w.end - w.begin)));
                return (
                  <div key={w.id} className="absolute inset-y-0 overflow-hidden border-l border-rule-2" style={{ left: `${((w.begin - line.begin) / lineSpan) * 100}%`, width: `${((w.end - w.begin) / lineSpan) * 100}%` }} title={`${w.text}: ${w.end - w.begin} ms, ${countSyllables(w.text)} syllable(s) by vowel groups`}>
                    <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${p * 100}%`, opacity: p > 0 && p < 1 ? 1 : 0.0 }} />
                    <div className="absolute inset-x-0 bottom-0 h-[5px] bg-paper-3" style={{ opacity: p >= 1 ? 1 : 0.45, background: p >= 1 ? "var(--color-paper)" : undefined }} />
                    <span className="mono absolute left-1 top-1 whitespace-nowrap text-[10px] text-paper-2 mix-blend-normal">{w.end - w.begin}</span>
                  </div>
                );
              })}
            </div>
            <div className="mono mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-paper-3">
              <span>Bar width is real word duration in ms. Ticks are word onsets from the file.</span>
              <span className="text-paper tabular-nums">{fmtClock(pos)} / {fmtClock(duration)}</span>
            </div>
          </>
        ) : (
          <Notice>No lines in this project. Open Konverter and load a file or the bundled example.</Notice>
        )}
      </Panel>

      <Panel className="mb-6" title={`Word ledger | ${stats.words} words on one time axis`} right={<Tag>from {name}</Tag>} bodyClass="p-0">
        <div className="max-h-[520px] overflow-y-auto overflow-x-hidden px-3 py-3">
          <WordMap doc={doc} total={doc.lines.length ? Math.max(duration, 1000) : 1000} activeLine={active} onSeek={seek} />
        </div>
      </Panel>

      <div className="mb-6 grid grid-cols-2 border border-rule bg-ink-1 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Lines" value={stats.lines} />
        <Stat label="Words" value={stats.words} />
        <Stat label="Syllables" value={stats.syl} hint="vowel groups, estimasi" />
        <Stat label="Median word" value={`${stats.med} ms`} />
        <Stat label="Longest word" value={`${stats.longest.end - stats.longest.begin} ms`} hint={stats.longest.text} accent />
        <Stat label="Validator" value={stats.issues.error + stats.issues.warn} hint={`${stats.issues.error} errors, ${stats.issues.warn} warnings`} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Panel title="Honesty ledger">
          <dl className="m-0 grid gap-x-5 gap-y-3 text-[13px] sm:grid-cols-[110px_1fr]">
            <dt className="eyebrow pt-0.5">Sintetis</dt>
            <dd className="m-0 text-paper-2">The demo clock is a timer, not audio. No waveform is drawn without a decoded file. The bundled sample is original text with authored timings, not derived from a recording.</dd>
            <dt className="eyebrow pt-0.5">Estimasi</dt>
            <dd className="m-0 text-paper-2">Syllable counts use vowel groups. Auto-Sync output is an estimate until you verify it by ear.</dd>
            <dt className="eyebrow pt-0.5">Network</dt>
            <dd className="m-0 text-paper-2">Cari Lirik and the translation panel are the only features that send anything. Both say so before you click.</dd>
            <dt className="eyebrow pt-0.5">Not covered</dt>
            <dd className="m-0 text-paper-2">The MMS model does not support Indonesian. Rhyme is not computed. Super lambat is mono and untested by ear on extreme sustained vocals.</dd>
          </dl>
        </Panel>
        <Panel title="Rooms">
          <ul className="m-0 list-none p-0">
            {ROUTES.filter((r) => r !== "studio").map((r, i) => (
              <li key={r} className="tick-row">
                <button className="group flex min-h-[52px] w-full items-start gap-3 bg-transparent py-2.5 text-left text-paper hover:bg-ink-2" onClick={() => go(r)}>
                  <span className="mono w-6 shrink-0 pt-0.5 text-[11px] text-paper-3 group-hover:text-accent">{String(i + 2).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{NAV[r].label}</span>
                    <span className="block text-[12px] leading-snug text-paper-3">{MODULES[r].line}</span>
                  </span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">{MODULES[r].tags.map(([k, t]) => <Tag key={t} kind={k === "net" ? "net" : undefined}>{t}</Tag>)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
