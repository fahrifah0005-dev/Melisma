import { memo, useEffect, useMemo, useRef, useState } from "react";
import { getPos, usePos, useStore } from "../state/store";
import { FileButton, Kbd, Modal, Notice, PageHead, Panel, Progress, Tag } from "../components/ui";
import { WordCard } from "../components/EditDock";
import { IconDownload, IconPause, IconPlay, IconRedo, IconUndo } from "../components/Icons";
import { FORMATS, serialize } from "../engine/convert";
import { applyGlobalOffset, autoSplit, deleteWord, joinPrev, nudge, repairMonotonic, repairOverlaps, setWord, snapLine, snapWord, splitLine, splitWord, type Sel } from "../engine/lyricedit";
import { spectrogram, type Spectrogram } from "../engine/spectrogram";
import { fmtClock } from "../engine/timefmt";
import { docEnd, type Doc, type Format } from "../engine/types";
import { cn } from "../utils/cn";

const LABEL = 44;
const ROW = 30;

interface Drag { l: number; w: number; mode: "begin" | "end" | "move"; x0: number; b0: number; e0: number; moved: boolean; cur: { begin: number; end: number } }

const Playhead = memo(function Playhead({ pps }: { pps: number }) {
  const pos = usePos();
  return <div className="playhead z-20" style={{ left: LABEL + (pos / 1000) * pps }} />;
});

function Follower({ box, pps, on }: { box: React.RefObject<HTMLDivElement | null>; pps: number; on: boolean }) {
  const pos = usePos();
  const { playing } = useStore();
  useEffect(() => {
    const el = box.current;
    if (!on || !playing || !el) return;
    const x = LABEL + (pos / 1000) * pps;
    if (x < el.scrollLeft + LABEL || x > el.scrollLeft + el.clientWidth - 80) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.3);
  }, [pos, on, playing, pps, box]);
  return null;
}

function SpecCanvas({ spec, width }: { spec: Spectrogram; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = spec.cols; c.height = spec.bins;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(spec.cols, spec.bins);
    for (let x = 0; x < spec.cols; x++) for (let y = 0; y < spec.bins; y++) {
      const v = spec.data[x * spec.bins + y] / 255;
      const o = (y * spec.cols + x) * 4;
      const k = Math.pow(v, 1.6);
      img.data[o] = 13 + k * 223; img.data[o + 1] = 12 + k * 218; img.data[o + 2] = 10 + k * 200; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, [spec]);
  return <canvas ref={ref} style={{ width, height: 96, display: "block" }} aria-label="Spectrogram" />;
}

function WaveLane({ peaks, width }: { peaks: Float32Array; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const W = Math.min(30000, Math.max(1, Math.floor(width)));
    c.width = W; c.height = 96;
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = "#8d8676";
    for (let x = 0; x < W; x++) {
      const a = Math.floor((x / W) * peaks.length), b = Math.max(a + 1, Math.floor(((x + 1) / W) * peaks.length));
      let m = 0;
      for (let i = a; i < b; i++) if (peaks[i] > m) m = peaks[i];
      const h = Math.max(1, m * 88);
      g.fillRect(x, 48 - h / 2, 1, h);
    }
  }, [peaks, width]);
  return <canvas ref={ref} style={{ width, height: 96, display: "block" }} aria-label="Waveform" />;
}

export function Editor() {
  const s = useStore();
  const { doc, selection, setSelection, commit, undo, redo, canUndo, canRedo, undoLabels, redoLabel, audio, audioBusy, loadAudio, toggle, playing, seek, duration, setLoop, onsets, download, name, toast, edits } = s;
  const [pps, setPps] = useState(80);
  const [view, setView] = useState<"wave" | "spec">("wave");
  const [tapMode, setTapMode] = useState(false);
  const [follow, setFollow] = useState(true);
  const [loopOn, setLoopOn] = useState(false);
  const [edges, setEdges] = useState<{ a: number; b: number } | null>(null);
  const [verify, setVerify] = useState(false);
  const [help, setHelp] = useState(false);
  const [offset, setOffset] = useState(0);
  const [fmt, setFmt] = useState<Format>("ttml");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [spec, setSpec] = useState<Spectrogram | null>(null);
  const [specBusy, setSpecBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const primary = selection[0];
  const word = primary ? doc.lines[primary.l]?.words[primary.w] : undefined;
  const total = Math.max(duration, docEnd(doc) + 1000, 1000);
  const W = (total / 1000) * pps;
  const flat = useMemo<Sel[]>(() => doc.lines.flatMap((l, i) => l.words.map((_, j) => ({ l: i, w: j }))), [doc]);
  const verified = useMemo(() => doc.lines.reduce((n, l) => n + l.words.filter((w) => w.verified).length, 0), [doc]);

  /* spectrogram on demand */
  useEffect(() => {
    if (view !== "spec" || !audio?.mono || spec) return;
    setSpecBusy(true);
    const t = window.setTimeout(() => { try { setSpec(spectrogram(audio.mono!, audio.sampleRate)); } catch { toast("Spectrogram failed on this file. Staying on the waveform.", "err"); setView("wave"); } setSpecBusy(false); }, 30);
    return () => window.clearTimeout(t);
  }, [view, audio, spec, toast]);
  useEffect(() => { setSpec(null); }, [audio]);

  /* loop: verify overrides manual loop */
  const loopRange = verify && word ? { a: Math.max(0, word.begin - 250), b: word.end + 350 } : loopOn && edges && edges.b > edges.a ? edges : null;
  const loopA = loopRange?.a ?? -1;
  const loopB = loopRange?.b ?? -1;
  useEffect(() => {
    setLoop(loopA >= 0 ? { a: loopA, b: loopB } : null);
  }, [loopA, loopB, setLoop]);
  useEffect(() => () => setLoop(null), [setLoop]);
  useEffect(() => { if (verify && word) seek(Math.max(0, word.begin - 250)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [verify, primary?.l, primary?.w]);

  /* selection helpers */
  const stepSel = (d: number) => {
    if (!flat.length) return;
    const idx = primary ? flat.findIndex((f) => f.l === primary.l && f.w === primary.w) : -1;
    const n = flat[Math.max(0, Math.min(flat.length - 1, (idx < 0 ? (d > 0 ? -1 : 1) : idx) + d))];
    setSelection([n]);
    const w = doc.lines[n.l].words[n.w];
    const el = box.current;
    if (el && w) { const x = LABEL + (w.begin / 1000) * pps; if (x < el.scrollLeft + LABEL || x > el.scrollLeft + el.clientWidth - 120) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.3); }
  };
  const act = (label: string, d: Doc, sel?: Sel[]) => { commit(label, d); if (sel) setSelection(sel); };

  const tap = () => {
    const cur = primary ?? flat[0];
    if (!cur) return;
    const t = Math.round(getPos());
    const w = doc.lines[cur.l].words[cur.w];
    let d = setWord(doc, cur.l, cur.w, { begin: t, end: t + Math.max(80, w.end - w.begin) });
    if (cur.w > 0) d = setWord(d, cur.l, cur.w - 1, { end: Math.max(d.lines[cur.l].words[cur.w - 1].begin, t) });
    commit(`Tap word ${cur.w + 1} of line ${cur.l + 1}`, d);
    const idx = flat.findIndex((f) => f.l === cur.l && f.w === cur.w);
    if (flat[idx + 1]) setSelection([flat[idx + 1]]);
  };
  const markVerified = () => {
    if (!primary || !word) return;
    const d = setWord(doc, primary.l, primary.w, { verified: true });
    commit("Verify word", d);
    const idx = flat.findIndex((f) => f.l === primary.l && f.w === primary.w);
    if (flat[idx + 1]) setSelection([flat[idx + 1]]);
  };
  const split = () => { if (primary && primary.w > 0) act("Split line at word", splitLine(doc, primary.l, primary.w), [{ l: primary.l + 1, w: 0 }]); else toast("Select a word that is not first in its line.", "err"); };
  const join = () => { if (primary && primary.l > 0) { const n = doc.lines[primary.l - 1].words.length; act("Join line to previous", joinPrev(doc, primary.l), [{ l: primary.l - 1, w: n + primary.w }]); } else toast("Select a word in a line that has a line before it.", "err"); };
  const nud = (d: number, end = false) => {
    if (!primary || !word) return;
    if (end) act(`Nudge end ${d > 0 ? "+" : ""}${d} ms`, setWord(doc, primary.l, primary.w, { end: Math.max(word.begin + 10, word.end + d) }));
    else act(`Nudge ${d > 0 ? "+" : ""}${d} ms`, nudge(doc, [primary], d, "selection"));
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && t.closest("input, textarea, select")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && t.closest("button") && (e.key === " " || e.key === "Enter")) return;
      const key = e.key;
      if (key === " ") { e.preventDefault(); if (tapMode) tap(); else toggle(); }
      else if (key === "ArrowRight") { e.preventDefault(); stepSel(1); }
      else if (key === "ArrowLeft") { e.preventDefault(); stepSel(-1); }
      else if (key === "," || key === "<") nud(e.shiftKey ? -250 : -50);
      else if (key === "." || key === ">") nud(e.shiftKey ? 250 : 50);
      else if (key === "[") nud(-50, true);
      else if (key === "]") nud(50, true);
      else if (key.toLowerCase() === "u") setEdges((x) => ({ a: Math.round(getPos()), b: x?.b ?? Math.round(getPos()) + 2000 }));
      else if (key.toLowerCase() === "i") setEdges((x) => ({ a: x?.a ?? Math.max(0, Math.round(getPos()) - 2000), b: Math.round(getPos()) }));
      else if (key.toLowerCase() === "l") setLoopOn((v) => !v);
      else if (key.toLowerCase() === "s") split();
      else if (key.toLowerCase() === "j") join();
      else if (key.toLowerCase() === "v") markVerified();
      else if (key.toLowerCase() === "m") setVerify((v) => !v);
      else if (key === "1") setPps((p) => Math.max(20, Math.round(p / 1.5)));
      else if (key === "2") setPps((p) => Math.min(600, Math.round(p * 1.5)));
      else if (key === "?") setHelp(true);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  /* drag edges */
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dm = ((e.clientX - d.x0) / pps) * 1000;
      let { b0: begin, e0: end } = d;
      if (d.mode === "begin") begin = Math.max(0, Math.min(d.e0 - 10, Math.round(d.b0 + dm)));
      else if (d.mode === "end") end = Math.max(d.b0 + 10, Math.round(d.e0 + dm));
      else { const mv = Math.max(-d.b0, Math.round(dm)); begin = d.b0 + mv; end = d.e0 + mv; }
      setDrag({ ...d, moved: d.moved || Math.abs(e.clientX - d.x0) > 3, cur: { begin, end } });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d || !d.moved) return;
      commit(d.mode === "move" ? "Drag word" : d.mode === "begin" ? "Drag word start" : "Drag word end", setWord(doc, d.l, d.w, d.cur));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [drag?.l, drag?.w, drag?.mode, pps, doc, commit]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (e: React.PointerEvent, l: number, w: number, mode: Drag["mode"]) => {
    e.stopPropagation();
    const wd = doc.lines[l].words[w];
    setSelection([{ l, w }]);
    setDrag({ l, w, mode, x0: e.clientX, b0: wd.begin, e0: wd.end, moved: false, cur: { begin: wd.begin, end: wd.end } });
  };

  const seekAt = (e: React.MouseEvent) => {
    const r = inner.current?.getBoundingClientRect();
    if (!r) return;
    seek(((e.clientX - r.left - LABEL) / pps) * 1000);
  };

  const tickStep = pps >= 240 ? 1 : pps >= 90 ? 2 : pps >= 45 ? 5 : 10;
  const ticks = Array.from({ length: Math.floor(total / 1000 / tickStep) + 1 }, (_, i) => i * tickStep);
  const chipBtn = "btn btn-sm";

  return (
    <div className="mx-auto max-w-[1360px]">
      <PageHead no="08 | Editor" title="Per-word timeline" lead="Tap boundaries, drag word edges, snap to onsets and verify by ear. Every change is a labeled, undoable step."
        aside={<><FileButton accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg" onFile={(f) => void loadAudio(f[0])} disabled={audioBusy}>{audioBusy ? "Decoding" : audio ? "Replace audio" : "Load audio"}</FileButton><button className="btn" onClick={() => setHelp(true)}>Keys <Kbd>?</Kbd></button></>} />

      <div className="panel mb-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary min-w-[104px]" onClick={toggle}>{playing ? <IconPause /> : <IconPlay />}{playing ? "Pause" : "Play"}</button>
          <button className="btn" onClick={() => seek(0)}>Restart</button>
          <ClockText />
          <Tag>{audio ? "audio clock" : "demo clock, sintetis"}</Tag>
          <span className="mx-1 hidden h-6 w-px bg-rule-2 sm:block" />
          <button className={cn(chipBtn, tapMode && "btn-on")} aria-pressed={tapMode} onClick={() => setTapMode((v) => !v)}>TAP mode <Kbd>Space</Kbd></button>
          <button className={cn(chipBtn, loopOn && "btn-on")} aria-pressed={loopOn} onClick={() => setLoopOn((v) => !v)}>Loop <Kbd>L</Kbd></button>
          <button className={chipBtn} onClick={() => setEdges((x) => ({ a: Math.round(getPos()), b: x?.b ?? Math.round(getPos()) + 2000 }))}>Edge in <Kbd>U</Kbd></button>
          <button className={chipBtn} onClick={() => setEdges((x) => ({ a: x?.a ?? Math.max(0, Math.round(getPos()) - 2000), b: Math.round(getPos()) }))}>Edge out <Kbd>I</Kbd></button>
          <button className={cn(chipBtn, follow && "btn-on")} aria-pressed={follow} onClick={() => setFollow((v) => !v)}>Follow</button>
          <button className={cn(chipBtn, verify && "btn-on")} aria-pressed={verify} onClick={() => setVerify((v) => !v)}>Mode Periksa <Kbd>M</Kbd></button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Signal view" className="flex">
            {(["wave", "spec"] as const).map((v) => <button key={v} role="radio" aria-checked={view === v} className={cn("btn btn-sm", view === v && "btn-on")} onClick={() => setView(v)} disabled={!audio?.mono}>{v === "wave" ? "Waveform" : "Spectrogram"}</button>)}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-[12px] text-paper-2">Zoom <Kbd>1</Kbd> <Kbd>2</Kbd>
            <input className="range !w-36" type="range" min={20} max={600} step={10} value={pps} onChange={(e) => setPps(+e.target.value)} aria-label="Zoom in pixels per second" />
            <span className="mono w-16 text-paper-3">{pps} px/s</span>
          </label>
          <label className="flex flex-wrap items-center gap-2 text-[12px] text-paper-2">Global offset
            <input className="field !w-24" type="number" step={10} value={offset} onChange={(e) => setOffset(parseInt(e.target.value || "0", 10) || 0)} aria-label="Global offset in milliseconds" />
            <button className={chipBtn} disabled={!offset} onClick={() => { act(`Global offset ${offset > 0 ? "+" : ""}${offset} ms`, applyGlobalOffset(doc, offset)); setOffset(0); }}>Apply</button>
          </label>
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <button className={chipBtn} disabled={!canUndo} onClick={undo} title={canUndo ? `Undo: ${undoLabels[0]}` : ""}><IconUndo />Undo{canUndo && <span className="chip ml-1">{undoLabels.length}</span>}</button>
            <button className={chipBtn} disabled={!canRedo} onClick={redo} title={redoLabel ? `Redo: ${redoLabel}` : ""}><IconRedo />Redo</button>
          </span>
        </div>
        <p className="mb-0 mt-2 text-[11.5px] text-paper-3">{canUndo ? `Last step: ${undoLabels[0]}.` : "No edits yet."} {edges ? `Loop edges ${fmtClock(edges.a)} to ${fmtClock(edges.b)}.` : "Loop edges unset."} {tapMode ? "TAP is on: Space sets the selected word start to the playhead and moves to the next word." : ""}</p>
      </div>

      <div className="panel">
        <div ref={box} className="strip relative overflow-y-auto" style={{ maxHeight: "min(62vh, 640px)", touchAction: "pan-x pan-y" }}>
          <Follower box={box} pps={pps} on={follow} />
          <div ref={inner} className="relative" style={{ width: LABEL + W + 80 }}>
            <div className="sticky top-0 z-10 h-6 border-b border-rule-2 bg-ink-1" onClick={seekAt} role="presentation">
              {ticks.map((t) => <span key={t} className="mono absolute top-0 h-full border-l border-rule-2 pl-1 text-[10px] leading-6 text-paper-3" style={{ left: LABEL + t * pps }}>{fmtClock(t * 1000).slice(0, -4)}</span>)}
            </div>
            <div className="relative border-b border-rule bg-ink-0" style={{ height: 96 }} onClick={seekAt} role="presentation">
              <div className="absolute inset-y-0" style={{ left: LABEL, width: W }}>
                {audio?.peaks && view === "wave" && <WaveLane peaks={audio.peaks} width={W} />}
                {audio?.mono && view === "spec" && (spec ? <SpecCanvas spec={spec} width={Math.min(W, (spec.cols / spec.colsPerSec) * pps)} /> : <span className="mono absolute left-3 top-3 text-[12px] text-paper-3">{specBusy ? "Computing spectrogram" : ""}</span>)}
                {!audio?.peaks && <span className="sticky left-14 top-3 block p-3 text-[12px] text-paper-3" style={{ width: 460 }}>No decoded audio. No waveform is drawn without it. Load a file above, or use the demo clock to practice TAP.</span>}
              </div>
              <span className="mono sticky left-0 top-0 z-10 inline-block bg-ink-0 px-1 text-[10px] text-paper-3" style={{ width: LABEL }}>{view === "wave" ? "wave" : "spec"}</span>
            </div>
            {onsets.length > 0 && (
              <div className="relative h-[10px] border-b border-rule" aria-label="Detected onsets, estimasi">
                {onsets.map((o) => <span key={o} className="absolute top-0 h-full w-px bg-paper-3" style={{ left: LABEL + (o / 1000) * pps }} />)}
              </div>
            )}
            {doc.lines.map((l, i) => (
              <div key={l.id} className="tick-row relative" style={{ height: ROW }} onClick={seekAt} role="presentation">
                <span className="mono sticky left-0 z-10 inline-flex h-full items-center bg-ink-1 pl-2 text-[10px] text-paper-3" style={{ width: LABEL }}>{String(i + 1).padStart(2, "0")}</span>
                {l.words.length === 0 && <div className="wbar" style={{ left: LABEL + (l.begin / 1000) * pps, width: ((l.end - l.begin) / 1000) * pps }} title="Line-level only. Run Auto-Sync for words." />}
                {l.words.map((w, j) => {
                  const live = drag && drag.l === i && drag.w === j ? drag.cur : w;
                  const sel = selection.some((x) => x.l === i && x.w === j);
                  return (
                    <div key={w.id} role="button" tabIndex={-1} aria-label={`${w.text}, ${live.begin} to ${live.end} ms`} aria-pressed={sel}
                      className={cn("absolute top-[3px] bottom-[3px] select-none overflow-hidden border text-[11px] leading-[22px]", sel ? "z-10 border-accent bg-ink-3 text-paper" : "border-rule-2 bg-ink-2 text-paper-2 hover:border-paper-3")}
                      style={{ left: LABEL + (live.begin / 1000) * pps, width: Math.max(6, ((live.end - live.begin) / 1000) * pps), touchAction: "none", cursor: "grab" }}
                      onPointerDown={(e) => startDrag(e, i, j, "move")} onClick={(e) => e.stopPropagation()} onDoubleClick={() => seek(w.begin)}>
                      <span className="pointer-events-none block truncate px-2">{w.text}</span>
                      {w.verified && <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-paper" />}
                      <span className="absolute inset-y-0 left-0 w-[8px] cursor-ew-resize" style={{ touchAction: "none" }} onPointerDown={(e) => startDrag(e, i, j, "begin")} />
                      <span className="absolute inset-y-0 right-0 w-[8px] cursor-ew-resize" style={{ touchAction: "none" }} onPointerDown={(e) => startDrag(e, i, j, "end")} />
                    </div>
                  );
                })}
              </div>
            ))}
            {edges && edges.b > edges.a && <div className="pointer-events-none absolute inset-y-0 border-x border-paper-3 bg-paper/5" style={{ left: LABEL + (edges.a / 1000) * pps, width: ((edges.b - edges.a) / 1000) * pps }} />}
            <Playhead pps={pps} />
          </div>
        </div>
      </div>

      {doc.lines.length === 0 && <div className="mt-3"><Notice>No lines in this project. Load a file in Konverter first.</Notice></div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel title={word ? `Selected word | ${word.text} | line ${primary!.l + 1}` : "Selected word"} right={word && <Tag>{word.verified ? "verified" : "not verified"}</Tag>}>
          {word && primary ? (
            <>
              <WordCard key={`${primary.l}_${primary.w}_${word.begin}_${word.end}_${word.text}`} l={primary.l} w={primary.w} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button className={chipBtn} onClick={() => nud(-50)}>-50 <Kbd>,</Kbd></button>
                <button className={chipBtn} onClick={() => nud(50)}>+50 <Kbd>.</Kbd></button>
                <button className={chipBtn} onClick={() => nud(-50, true)}>End -50 <Kbd>[</Kbd></button>
                <button className={chipBtn} onClick={() => nud(50, true)}>End +50 <Kbd>]</Kbd></button>
                <button className={chipBtn} onClick={markVerified}>Verify and advance <Kbd>V</Kbd></button>
                <button className={chipBtn} onClick={split}>Split line <Kbd>S</Kbd></button>
                <button className={chipBtn} onClick={join}>Join to previous <Kbd>J</Kbd></button>
                <button className={chipBtn} onClick={() => act("Split word at playhead", splitWord(doc, primary.l, primary.w, getPos()), [])}>Split word</button>
                <button className={chipBtn} onClick={() => act("Delete word", deleteWord(doc, primary.l, primary.w), [])}>Delete word</button>
                <button className={chipBtn} disabled={!onsets.length} onClick={() => { const r = snapWord(doc, primary.l, primary.w, onsets); if (r.moved) act("Snap word to onset", r.doc); else toast("No onset within 160 ms. Nothing moved.", "err"); }}>Snap to onset</button>
              </div>
            </>
          ) : <Notice>Select a word on the timeline, or press Right to start from the first word.</Notice>}
        </Panel>
        <Panel title="Pipeline and verification">
          <div className="mb-3">
            <div className="mb-1.5 flex items-baseline justify-between text-[12px] text-paper-2"><span>Verified by ear</span><span className="mono">{verified} / {flat.length}</span></div>
            <Progress value={flat.length ? verified / flat.length : 0} label="Words verified" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={chipBtn} disabled={!onsets.length} onClick={() => { let d = doc, n = 0; doc.lines.forEach((_, i) => { const r = snapLine(d, i, onsets); d = r.doc; n += r.count; }); if (n) act(`Snap all to onsets (${n})`, d); else toast("No word start had an onset within 160 ms.", "err"); }}>Snap all to onsets</button>
            <button className={chipBtn} onClick={() => act("Repair monotonic order", repairMonotonic(doc))}>Repair order</button>
            <button className={chipBtn} onClick={() => act("Repair overlaps", repairOverlaps(doc))}>Repair overlaps</button>
            <button className={chipBtn} onClick={() => { const d = autoSplit(doc, 8); if (d.lines.length === doc.lines.length) toast("No line has more than 8 words.", "err"); else act("Auto-split long lines", d, []); }}>Auto-split</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select className="field !w-auto" value={fmt} onChange={(e) => setFmt(e.target.value as Format)} aria-label="Export format">{FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
            <button className={chipBtn} onClick={() => { const i = FORMATS.find((f) => f.id === fmt)!; download(`${name.replace(/\.[^.]+$/, "")}_edit.${i.ext}`, serialize(doc, fmt), i.mime); }}><IconDownload />Export</button>
            <span className="text-[11.5px] text-paper-3">{edits} edit(s) this session</span>
          </div>
          <p className="mb-0 mt-3 text-[11.5px] text-paper-3">Mode Periksa loops the selected word. Press V to mark it verified and move on. Onsets are estimasi.</p>
        </Panel>
      </div>

      {help && (
        <Modal title="Editor keys" onClose={() => setHelp(false)}>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
            {([["Space", "Play or pause. In TAP mode: set the selected word start to the playhead, then advance"], ["Kiri / Kanan", "Select previous or next word"], [", and .", "Nudge selected word by 50 ms (with Shift, 250 ms)"], ["[ and ]", "Shorten or lengthen the selected word end by 50 ms"], ["U and I", "Set loop in and out edges at the playhead"], ["L", "Loop on or off"], ["S", "Split line at the selected word"], ["J", "Join the line to the previous one"], ["V", "Mark verified and advance"], ["M", "Mode Periksa: auto-loop the selected word"], ["1 and 2", "Zoom out and in"], ["Ctrl+Z, Ctrl+Shift+Z", "Undo and redo"], ["?", "This list"]] as const).map(([k, d]) => (
              <div key={k} className="contents"><dt><Kbd>{k}</Kbd></dt><dd className="m-0 text-paper-2">{d}</dd></div>
            ))}
          </dl>
          <p className="mb-0 mt-4 text-[12px] text-paper-3">Drag a word body to move it, or drag its left or right edge to change start or end. Double-click a word to seek to it.</p>
        </Modal>
      )}
    </div>
  );
}

function ClockText() {
  const pos = usePos();
  const { duration } = useStore();
  return <span className="mono text-[15px] tabular-nums">{fmtClock(pos)} <span className="text-paper-3">/ {fmtClock(duration)}</span></span>;
}
