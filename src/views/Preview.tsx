import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getPos, useStore, usePos } from "../state/store";
import { Kbd, Notice, PageHead, Panel, Tag, FileButton } from "../components/ui";
import { Mark } from "../components/Logo";
import { Waveform } from "../components/Waveform";
import { EditDock } from "../components/EditDock";
import { IconPause, IconPlay } from "../components/Icons";
import { STYLES, StageWord, type RevealStyle } from "../stage/revealStyles";
import { fmtClock } from "../engine/timefmt";
import { playheadWindow, slow4x, wordWindow } from "../engine/timestretch";
import type { Doc, Word } from "../engine/types";
import type { Sel } from "../engine/lyricedit";
import { cn } from "../utils/cn";

function Clock() {
  const pos = usePos();
  const { duration } = useStore();
  return <span className="mono text-[15px] tabular-nums text-paper">{fmtClock(pos)} <span className="text-paper-3">/ {fmtClock(duration)}</span></span>;
}

function Stage({ doc, style, edit, auto }: { doc: Doc; style: RevealStyle; edit: boolean; auto: boolean }) {
  const { viewOffset, selection, setSelection, seek } = useStore();
  const pos = usePos();
  const t = pos + viewOffset;
  const box = useRef<HTMLDivElement>(null);
  let active = -1;
  for (let i = 0; i < doc.lines.length; i++) if (doc.lines[i].begin <= t) active = i;
  const focus = Math.max(0, active);

  useEffect(() => {
    if (!auto || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-line="${focus}"]`);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: reduce ? "auto" : "smooth" });
  }, [focus, auto, doc.lines.length, style.id]);

  const click = (l: number, wi: number, w: Word, e: React.MouseEvent) => {
    if (!edit) { seek(w.begin - viewOffset); return; }
    const cur = selection[0];
    if (e.shiftKey && cur && cur.l === l) {
      const [a, b] = [Math.min(cur.w, wi), Math.max(cur.w, wi)];
      setSelection(Array.from({ length: b - a + 1 }, (_, k) => ({ l, w: a + k })));
    } else if (e.ctrlKey || e.metaKey) {
      const has = selection.some((x) => x.l === l && x.w === wi);
      setSelection(has ? selection.filter((x) => !(x.l === l && x.w === wi)) : [...selection, { l, w: wi }]);
    } else setSelection([{ l, w: wi }]);
  };
  const isSel = (l: number, w: number) => selection.some((x: Sel) => x.l === l && x.w === w);

  return (
    <div ref={box} className="stage ruled" style={{ height: "min(58vh, 540px)", position: "relative" }} aria-label="Karaoke stage" role="region">
      <div style={{ paddingTop: "16vh", paddingBottom: "20vh" }}>
        {doc.lines.length === 0 && <div className="p-6"><Notice>No lines to show. Load a file in Konverter, then open Preview.</Notice></div>}
        {doc.lines.map((l, i) => {
          const d = Math.abs(i - focus);
          const words = l.words.length ? l.words : [{ id: `${l.id}_t`, text: l.text, begin: l.begin, end: l.end, sp: false } as Word];
          return (
            <div key={l.id} className="stage-line" data-line={i} data-d={d > 1 ? 2 : d}>
              {d <= 3 || edit
                ? words.map((w, wi) => <StageWord key={w.id} w={w} t={t} style={style} selected={isSel(i, wi)} onClick={(e) => click(i, wi, w, e)} />)
                : words.map((w) => <span key={w.id} className="rw" style={{ color: "var(--dim)" }}>{w.text}</span>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NowPlaying() {
  const { audio, doc, name } = useStore();
  const tags = audio?.tags ?? null;
  const art = useMemo(() => (tags?.art ? URL.createObjectURL(new Blob([tags.art.data as BlobPart], { type: tags.art.mime })) : null), [tags]);
  const [artOk, setArtOk] = useState(true);
  useEffect(() => { setArtOk(true); return () => { if (art) URL.revokeObjectURL(art); }; }, [art]);
  const title = tags?.title || doc.title || name;
  const artist = tags?.artist || doc.artist || "Unknown artist";
  const kbps = audio && audio.duration ? Math.round((audio.size * 8) / audio.duration / 1000) : 0;
  const codec = audio
    ? [tags?.container || audio.mime || "unknown container", kbps ? `about ${kbps} kbps (estimasi)` : null, audio.sampleRate ? `${audio.sampleRate} Hz` : null, audio.channels ? `${audio.channels} ch` : null, `${(audio.size / 1048576).toFixed(1)} MB`].filter(Boolean).join(" | ")
    : "No audio file loaded";
  return (
    <Panel title="Now playing" right={<Tag>{tags && (tags.title || tags.artist) ? "embedded tags" : "project file"}</Tag>}>
      <div className="flex gap-4">
        <div className="flex h-[96px] w-[96px] shrink-0 items-center justify-center border border-rule bg-ink-0 text-paper-3">
          {art && artOk ? <img src={art} alt="Embedded cover art" className="h-full w-full object-cover" onError={() => setArtOk(false)} /> : <Mark size={56} />}
        </div>
        <div className="min-w-0">
          <div className="display truncate text-[20px] leading-tight">{title}</div>
          <div className="truncate text-[13px] text-paper-2">{artist}</div>
          <div className="mono mt-1 truncate text-[11px] text-paper-3">{[tags?.album, tags?.year, tags?.genre].filter(Boolean).join(" | ") || "no album, year or genre"}</div>
        </div>
      </div>
      <p className="mono mb-0 mt-3 break-words text-[11px] leading-relaxed text-paper-3">{codec}</p>
      <p className="mb-0 mt-1 text-[11.5px] text-paper-3">{audio ? `Tags: ${tags?.status ?? "not read"} ${audio.decodeNote}` : "Embedded tags are read locally when you load a file. Online metadata lookup is not included in this build."}</p>
    </Panel>
  );
}

function SlowPanel() {
  const { audio, selection, doc, setSlowStopper, pause, toast } = useStore();
  const src = useRef<AudioBufferSourceNode | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const [status, setStatus] = useState("Idle. Select a word in Mode Edit, or place the playhead, then render.");
  const [busy, setBusy] = useState(false);
  const stop = useCallback(() => { try { src.current?.stop(); } catch { /* already stopped */ } src.current = null; }, []);
  useEffect(() => { setSlowStopper(stop); return () => { setSlowStopper(null); stop(); }; }, [setSlowStopper, stop]);

  const render = () => {
    if (!audio?.mono) { toast("Super lambat needs a decoded audio file. Load audio first.", "err"); return; }
    stop();
    pause();
    const w = selection[0] ? doc.lines[selection[0].l]?.words[selection[0].w] : undefined;
    const dur = audio.duration * 1000;
    const win = w ? wordWindow(w.begin, w.end, dur) : playheadWindow(getPos(), dur);
    setBusy(true);
    setStatus("Rendering");
    window.setTimeout(() => {
      try {
        const sr = audio.sampleRate;
        const seg = audio.mono!.slice(Math.floor((win.from / 1000) * sr), Math.floor((win.to / 1000) * sr));
        const t0 = performance.now();
        const out = slow4x(seg);
        const ms = Math.round(performance.now() - t0);
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx.current = ctx.current ?? new AC();
        void ctx.current.resume();
        const buf = ctx.current.createBuffer(1, out.length, sr);
        buf.copyToChannel(out as Float32Array<ArrayBuffer>, 0);
        const node = ctx.current.createBufferSource();
        node.buffer = buf;
        node.connect(ctx.current.destination);
        node.onended = () => { if (src.current === node) src.current = null; };
        node.start();
        src.current = node;
        setStatus(`Source: ${w ? `word "${w.text}"` : "playhead position"} | window ${fmtClock(win.from)} to ${fmtClock(win.to)} (${((win.to - win.from) / 1000).toFixed(1)} s) | rendered in ${ms} ms | 4x, mono, pitch preserved`);
      } catch (e) {
        setStatus("Render failed: " + (e instanceof Error ? e.message : String(e)));
      } finally { setBusy(false); }
    }, 30);
  };

  return (
    <Panel title="Super lambat | 4x slowdown" right={<Tag>offline</Tag>}>
      <p className="mt-0 text-[12.5px] text-paper-2">Two-stage WSOLA, 2x then 2x. Renders the selected word (start minus 0.6 s to end plus 0.9 s) or, with nothing selected, the playhead position. Window is capped at 8 s. Plays through its own output and stops when main audio plays.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={render} disabled={busy || !audio}>{busy ? "Rendering" : "Render and play"}</button>
        <button className="btn" onClick={stop}>Stop</button>
      </div>
      <p className="mono mb-0 mt-3 break-words text-[11.5px] leading-relaxed text-paper-2" role="status">{audio ? status : "Load an audio file to enable Super lambat."}</p>
      <p className="mb-0 mt-2 text-[11.5px] text-paper-3">Mono output. Quality on extreme sustained vocals is untested by ear.</p>
    </Panel>
  );
}

const LANGS = [["id", "Indonesian"], ["en", "English"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["pt", "Portuguese"], ["ja", "Japanese"]];
function TranslatePanel() {
  const { doc, selection, toast } = useStore();
  const [from, setFrom] = useState("en");
  const [to, setTo] = useState("id");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const lineIdx = selection[0]?.l ?? 0;
  const text = doc.lines[lineIdx]?.text ?? "";
  const go = async () => {
    if (!text) return;
    setBusy(true);
    try {
      const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`);
      const j = await r.json();
      setOut(String(j?.responseData?.translatedText ?? ""));
      if (!j?.responseData?.translatedText) throw new Error("empty answer");
    } catch (e) {
      toast(`Translation failed: ${e instanceof Error ? e.message : "network error"}. Check your connection and try again.`, "err");
    } finally { setBusy(false); }
  };
  return (
    <Panel title="Translation | machine" right={<Tag kind="net">Network: MyMemory</Tag>}>
      <p className="mt-0 text-[12.5px] text-paper-2">Translates line {lineIdx + 1} (the selected word's line, or line 1). Pressing Translate sends that line's text to api.mymemory.translated.net. Output is machine translation and can be wrong.</p>
      <p className="mono mt-0 truncate text-[12px] text-paper-3">{text || "No line"}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="field !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Source language">{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
        <span className="text-[12px] text-paper-3">to</span>
        <select className="field !w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Target language">{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
        <button className="btn" onClick={go} disabled={busy || !text}>{busy ? "Translating" : "Translate line"}</button>
      </div>
      {out && <p className="mb-0 mt-3 border-l-2 border-rule-2 pl-3 text-[14px]">{out}<span className="mt-1 block text-[11px] text-paper-3">Terjemahan mesin (MyMemory), belum diperiksa.</span></p>}
    </Panel>
  );
}

export function Preview() {
  const s = useStore();
  const { doc, audio, audioBusy, playing, toggle, seek, rate, setRate, viewOffset, setViewOffset, duration, loadAudio, clearAudio } = s;
  const [styleId, setStyleId] = useState("apple");
  const [edit, setEdit] = useState(false);
  const [auto, setAuto] = useState(true);
  const style = STYLES.find((x) => x.id === styleId) ?? STYLES[0];

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && t.closest("input, select, textarea")) return;
      if (e.key === " ") { if (t && t.closest("button, [role=radio], [role=slider]")) return; e.preventDefault(); toggle(); }
      else if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey) setEdit((v) => !v);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [toggle]);

  const scrub = (e: React.MouseEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); };

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="07 | Preview" title="Karaoke stage" lead="Word-sync playback of the loaded project. Without audio the stage runs on a demo clock. With a decoded file, the waveform is real and the clock follows the audio."
        aside={<FileButton accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg" onFile={(f) => void loadAudio(f[0])} disabled={audioBusy}>{audioBusy ? "Decoding" : audio ? "Replace audio" : "Load audio"}</FileButton>} />

      <div className="strip mb-3 flex gap-1.5 pb-1" role="radiogroup" aria-label="Reveal style">
        {STYLES.map((x) => (
          <button key={x.id} role="radio" aria-checked={styleId === x.id} onClick={() => setStyleId(x.id)}
            className={cn("btn btn-sm shrink-0", styleId === x.id && "btn-on")}>{x.label}</button>
        ))}
      </div>
      <p className="mb-3 mt-0 text-[12px] text-paper-3"><span className="text-paper-2">{style.label}:</span> {style.mechanism} Face: {style.font}, bundled and OFL. If the font file does not load, the system stack ({style.fallback}) is used and typography will differ.</p>

      <Stage doc={doc} style={style} edit={edit} auto={auto} />

      <div className="panel mt-3 border-t-0 p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <button className="btn btn-primary min-w-[112px]" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <IconPause /> : <IconPlay />}{playing ? "Pause" : "Play"}</button>
          <button className="btn" onClick={() => seek(0)}>Restart</button>
          <Clock />
          <Tag>{audio ? "audio clock" : "demo clock, sintetis"}</Tag>
          <label className="flex items-center gap-2 text-[12px] text-paper-2">Speed
            <select className="field !w-auto" value={rate} onChange={(e) => setRate(+e.target.value)} aria-label="Playback rate">
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={r}>{r}x</option>)}
            </select>
          </label>
          <div className="flex items-center gap-1 text-[12px] text-paper-2">
            <span>View offset</span>
            <button className="btn btn-sm" onClick={() => setViewOffset(viewOffset - 50)} aria-label="View offset minus 50 ms">-50</button>
            <input className="field !w-[84px] text-center" type="number" step={10} value={viewOffset} onChange={(e) => setViewOffset(parseInt(e.target.value || "0", 10) || 0)} aria-label="View offset in milliseconds" />
            <button className="btn btn-sm" onClick={() => setViewOffset(viewOffset + 50)} aria-label="View offset plus 50 ms">+50</button>
            <span className="text-paper-3">ms</span>
          </div>
          <button className={cn("btn btn-sm", auto && "btn-on")} aria-pressed={auto} onClick={() => setAuto((v) => !v)}>Autoscroll</button>
          <button className={cn("btn btn-sm", edit && "btn-on")} aria-pressed={edit} onClick={() => setEdit((v) => !v)}>Mode Edit <Kbd>E</Kbd></button>
        </div>
        <div className="mt-3">
          {audio?.peaks ? (
            <Waveform peaks={audio.peaks} duration={duration} onSeek={seek} />
          ) : (
            <>
              <div className="relative h-[28px] cursor-pointer border border-rule bg-ink-0" onClick={scrub} role="presentation"><TimeBar /></div>
              <p className="mb-0 mt-1.5 text-[11.5px] text-paper-3">{audio ? "This file could not be decoded, so no waveform is drawn." : "No waveform: Melisma does not draw one without a decoded file. This bar scrubs the demo clock."}</p>
            </>
          )}
        </div>
        {audio && <div className="mt-2"><button className="btn btn-quiet btn-sm" onClick={clearAudio}>Remove audio ({audio.name})</button></div>}
        <p className="mb-0 mt-2 text-[11.5px] text-paper-3"><Kbd>Space</Kbd> play or pause | <Kbd>E</Kbd> Mode Edit | Click a word to seek, or to select it in Mode Edit.</p>
      </div>

      {edit && <EditDock />}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <NowPlaying />
        <SlowPanel />
      </div>
      <div className="mt-6"><TranslatePanel /></div>
    </div>
  );
}

function TimeBar() {
  const pos = usePos();
  const { duration } = useStore();
  const pct = duration ? Math.min(100, (pos / duration) * 100) : 0;
  return (<><div className="absolute inset-y-0 left-0 bg-accent/10" style={{ width: `${pct}%` }} /><div className="playhead" style={{ left: `${pct}%` }} /></>);
}
