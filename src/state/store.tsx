import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { type Doc, docEnd } from "../engine/types";
import type { Sel } from "../engine/lyricedit";
import { parseAny } from "../engine/convert";
import { sampleTtml, SAMPLE_NAME } from "../engine/sample";
import { readTags, type Tags } from "../engine/audiotags";
import { peaksOf, toMono } from "../engine/timestretch";
import { detectOnsets } from "../engine/autosync";

export type Route = "studio" | "konverter" | "autosync" | "ai" | "whisper" | "lyrics" | "preview" | "editor" | "validator";
export const ROUTES: Route[] = ["studio", "konverter", "autosync", "ai", "whisper", "lyrics", "preview", "editor", "validator"];

interface Entry { label: string; doc: Doc }
interface Hist { doc: Doc; original: Doc; name: string; past: Entry[]; future: Entry[]; edits: number }
export interface Toast { id: number; msg: string; kind: "ok" | "err" }
export interface Draft { name: string; doc: Doc; original: Doc; savedAt: number }

export interface AudioInfo {
  name: string;
  url: string;
  size: number;
  mime: string;
  tags: Tags | null;
  mono: Float32Array | null;
  peaks: Float32Array | null;
  sampleRate: number;
  channels: number;
  duration: number;
  decodeNote: string;
  buffer: AudioBuffer | null;
}

export interface Loop { a: number; b: number }

interface Store {
  doc: Doc;
  original: Doc;
  name: string;
  canUndo: boolean;
  canRedo: boolean;
  undoLabels: string[];
  redoLabel: string | null;
  edits: number;
  commit: (label: string, doc: Doc) => void;
  undo: () => void;
  redo: () => void;
  resetAll: () => void;
  loadProject: (doc: Doc, name: string) => void;
  selection: Sel[];
  setSelection: (s: Sel[]) => void;
  route: Route;
  go: (r: Route) => void;
  toasts: Toast[];
  toast: (msg: string, kind?: "ok" | "err") => void;
  logs: { t: string; msg: string }[];
  log: (msg: string) => void;
  download: (name: string, text: string, mime: string) => void;
  modal: { name: string; text: string } | null;
  closeModal: () => void;
  draft: Draft | null;
  restoreDraft: () => void;
  discardDraft: () => void;
  audio: AudioInfo | null;
  audioBusy: boolean;
  loadAudio: (f: File) => Promise<void>;
  clearAudio: () => void;
  onsets: number[];
  playing: boolean;
  rate: number;
  setRate: (r: number) => void;
  viewOffset: number;
  setViewOffset: (n: number) => void;
  duration: number;
  loop: Loop | null;
  setLoop: (l: Loop | null) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (ms: number) => void;
  setSlowStopper: (fn: (() => void) | null) => void;
  converted: number;
  bumpConverted: (n: number) => void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = (): Store => {
  const c = useContext(Ctx);
  if (!c) throw new Error("Store missing");
  return c;
};

const DRAFT_KEY = "melisma.draft.v1";
const COUNT_KEY = "melisma.converted.v1";

function initialDoc(): Doc {
  return parseAny(sampleTtml()).doc;
}

function routeFromHash(): Route {
  const h = window.location.hash.replace(/^#\/?/, "") as Route;
  return ROUTES.includes(h) ? h : "studio";
}

const posRef = { v: 0 };
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
export const getPos = () => posRef.v;
/** Live playback position in ms. Re-renders its component every frame while playing. */
export function usePos(): number {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => { subs.delete(cb); }; },
    () => posRef.v,
    () => 0,
  );
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [hist, setHist] = useState<Hist>(() => {
    const d = initialDoc();
    return { doc: d, original: d, name: SAMPLE_NAME, past: [], future: [], edits: 0 };
  });
  const [selection, setSelection] = useState<Sel[]>([]);
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [logs, setLogs] = useState<{ t: string; msg: string }[]>([]);
  const [modal, setModal] = useState<{ name: string; text: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [audio, setAudio] = useState<AudioInfo | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [onsets, setOnsets] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);
  const [viewOffset, setViewOffset] = useState(0);
  const [loop, setLoopState] = useState<Loop | null>(null);
  const [converted, setConverted] = useState<number>(() => {
    try { return parseInt(localStorage.getItem(COUNT_KEY) || "0", 10) || 0; } catch { return 0; }
  });

  const elRef = useRef<HTMLAudioElement | null>(null);
  const demo = useRef({ base: 0, t0: 0 });
  const live = useRef({ playing: false, rate: 1, loop: null as Loop | null, hasAudio: false, dur: 0 });
  const raf = useRef(0);
  const slowStop = useRef<(() => void) | null>(null);
  const toastId = useRef(1);

  const duration = audio ? audio.duration * 1000 : docEnd(hist.doc) + 2500;
  live.current.dur = duration;
  live.current.hasAudio = !!audio;
  live.current.loop = loop;
  live.current.rate = rate;

  const log = useCallback((msg: string) => {
    const d = new Date();
    const t = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
    setLogs((l) => [{ t, msg }, ...l].slice(0, 6));
  }, []);

  const toast = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = toastId.current++;
    setToasts((t) => [...t, { id, msg, kind }]);
    log(msg);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "err" ? 7000 : 4200);
  }, [log]);

  /* routing */
  const go = useCallback((r: Route) => {
    setRoute(r);
    if (window.location.hash !== `#/${r}`) history.replaceState(null, "", `#/${r}`);
  }, []);
  useEffect(() => {
    const f = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);

  /* history */
  const commit = useCallback((label: string, doc: Doc) => {
    setHist((h) => ({ ...h, doc, past: [...h.past.slice(-99), { label, doc: h.doc }], future: [], edits: h.edits + 1 }));
  }, []);
  const undo = useCallback(() => {
    setHist((h) => {
      const e = h.past[h.past.length - 1];
      if (!e) return h;
      return { ...h, doc: e.doc, past: h.past.slice(0, -1), future: [{ label: e.label, doc: h.doc }, ...h.future], edits: h.edits + 1 };
    });
  }, []);
  const redo = useCallback(() => {
    setHist((h) => {
      const e = h.future[0];
      if (!e) return h;
      return { ...h, doc: e.doc, past: [...h.past, { label: e.label, doc: h.doc }], future: h.future.slice(1), edits: h.edits + 1 };
    });
  }, []);
  const resetAll = useCallback(() => {
    setHist((h) => ({ ...h, doc: h.original, past: [...h.past.slice(-99), { label: "Reset all edits", doc: h.doc }], future: [], edits: h.edits + 1 }));
    setSelection([]);
  }, []);
  const loadProject = useCallback((doc: Doc, name: string) => {
    setHist({ doc, original: doc, name, past: [], future: [], edits: 0 });
    setSelection([]);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
    setDraft(null);
    posRef.v = 0; demo.current = { base: 0, t0: performance.now() }; notify();
  }, []);

  /* drafts: localStorage only */
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Draft;
        if (d?.doc?.lines?.length) setDraft(d);
      }
    } catch { /* ignore corrupt draft */ }
  }, []);
  useEffect(() => {
    if (!hist.edits) return;
    const t = window.setTimeout(() => {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ name: hist.name, doc: hist.doc, original: hist.original, savedAt: Date.now() } satisfies Draft)); } catch { /* quota */ }
    }, 500);
    return () => window.clearTimeout(t);
  }, [hist.edits, hist.doc, hist.name, hist.original]);
  const restoreDraft = useCallback(() => {
    if (!draft) return;
    setHist({ doc: draft.doc, original: draft.original, name: draft.name, past: [], future: [], edits: 1 });
    setDraft(null);
    toast(`Draft restored: ${draft.name}. Undo history starts fresh.`);
  }, [draft, toast]);
  const discardDraft = useCallback(() => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    setDraft(null);
    toast("Draft discarded from this browser.");
  }, [toast]);

  /* download */
  const download = useCallback((name: string, text: string, mime: string) => {
    if (window.self !== window.top) { setModal({ name, text }); return; }
    try {
      const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`Saved ${name} to your downloads folder.`);
    } catch {
      setModal({ name, text });
    }
  }, [toast]);

  const bumpConverted = useCallback((n: number) => {
    setConverted((c) => {
      const v = c + n;
      try { localStorage.setItem(COUNT_KEY, String(v)); } catch { /* ignore */ }
      return v;
    });
  }, []);

  /* playback clock */
  const stopLoop = useCallback(() => { cancelAnimationFrame(raf.current); }, []);
  const tick = useCallback(() => {
    const L = live.current;
    const el = elRef.current;
    let p = L.hasAudio && el ? el.currentTime * 1000 : demo.current.base + (performance.now() - demo.current.t0) * L.rate;
    if (L.loop && p >= L.loop.b) {
      p = L.loop.a;
      if (L.hasAudio && el) el.currentTime = p / 1000; else demo.current = { base: p, t0: performance.now() };
    }
    if (!L.hasAudio && p >= L.dur) {
      p = L.dur;
      L.playing = false;
      setPlaying(false);
    }
    posRef.v = p;
    notify();
    if (L.playing) raf.current = requestAnimationFrame(tick);
  }, []);

  const play = useCallback(() => {
    const L = live.current;
    slowStop.current?.();
    if (L.hasAudio && elRef.current) {
      elRef.current.playbackRate = L.rate;
      void elRef.current.play().catch(() => { /* user gesture required */ });
    } else {
      if (posRef.v >= L.dur - 5) posRef.v = 0;
      demo.current = { base: posRef.v, t0: performance.now() };
    }
    L.playing = true;
    setPlaying(true);
    stopLoop();
    raf.current = requestAnimationFrame(tick);
  }, [tick, stopLoop]);
  const pause = useCallback(() => {
    const L = live.current;
    if (L.hasAudio && elRef.current) elRef.current.pause();
    L.playing = false;
    setPlaying(false);
    stopLoop();
    if (!L.hasAudio) { notify(); }
  }, [stopLoop]);
  const toggle = useCallback(() => { if (live.current.playing) pause(); else play(); }, [play, pause]);
  const seek = useCallback((ms: number) => {
    const L = live.current;
    const v = Math.max(0, Math.min(L.dur, ms));
    if (L.hasAudio && elRef.current) elRef.current.currentTime = v / 1000;
    demo.current = { base: v, t0: performance.now() };
    posRef.v = v;
    notify();
  }, []);
  const setRate = useCallback((r: number) => {
    demo.current = { base: posRef.v, t0: performance.now() };
    setRateState(r);
    live.current.rate = r;
    if (elRef.current) elRef.current.playbackRate = r;
  }, []);
  const setLoop = useCallback((l: Loop | null) => { setLoopState(l); live.current.loop = l; }, []);
  useEffect(() => () => stopLoop(), [stopLoop]);

  /* audio loading */
  const clearAudio = useCallback(() => {
    pause();
    if (audio) URL.revokeObjectURL(audio.url);
    if (elRef.current) { elRef.current.removeAttribute("src"); elRef.current.load(); }
    setAudio(null);
    setOnsets([]);
    live.current.hasAudio = false;
    seek(0);
  }, [audio, pause, seek]);

  const loadAudio = useCallback(async (f: File) => {
    setAudioBusy(true);
    try {
      pause();
      if (audio) URL.revokeObjectURL(audio.url);
      const url = URL.createObjectURL(f);
      const buf = await f.arrayBuffer();
      const tags = readTags(buf);
      let mono: Float32Array | null = null, peaks: Float32Array | null = null, sampleRate = 0, channels = 0, dur = 0, decodeNote = "Decoded locally in this browser.";
      let decoded: AudioBuffer | null = null;
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AC();
        decoded = await ctx.decodeAudioData(buf.slice(0));
        void ctx.close();
        const chans: Float32Array[] = [];
        for (let c = 0; c < decoded.numberOfChannels; c++) chans.push(decoded.getChannelData(c));
        mono = toMono(chans);
        peaks = peaksOf(mono, 4000);
        sampleRate = decoded.sampleRate; channels = decoded.numberOfChannels; dur = decoded.duration;
      } catch {
        decodeNote = "This browser could not decode the file. Playback may still work, but waveform, onsets and Super lambat are unavailable.";
        dur = await new Promise<number>((res) => {
          const a = new Audio();
          a.preload = "metadata";
          a.onloadedmetadata = () => res(a.duration || 0);
          a.onerror = () => res(0);
          a.src = url;
        });
      }
      if (!dur) throw new Error("The browser cannot read this file as audio. Convert it to WAV, MP3, M4A or FLAC and try again.");
      if (!elRef.current) { elRef.current = new Audio(); elRef.current.preload = "auto"; elRef.current.onended = () => { live.current.playing = false; setPlaying(false); stopLoop(); }; }
      elRef.current.src = url;
      elRef.current.playbackRate = live.current.rate;
      live.current.hasAudio = true;
      setAudio({ name: f.name, url, size: f.size, mime: f.type, tags, mono, peaks, sampleRate, channels, duration: dur, decodeNote, buffer: decoded });
      seek(0);
      if (mono) setOnsets(detectOnsets(mono, sampleRate, 0.6));
      toast(`Audio loaded: ${f.name}. Open Preview or Editor to use it. Nothing was uploaded.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Audio could not be loaded.", "err");
    } finally {
      setAudioBusy(false);
    }
  }, [audio, pause, seek, toast, stopLoop]);

  const value: Store = useMemo(() => ({
    doc: hist.doc, original: hist.original, name: hist.name,
    canUndo: hist.past.length > 0, canRedo: hist.future.length > 0,
    undoLabels: hist.past.map((p) => p.label).reverse(), redoLabel: hist.future[0]?.label ?? null, edits: hist.edits,
    commit, undo, redo, resetAll, loadProject, selection, setSelection, route, go, toasts, toast, logs, log,
    download, modal, closeModal: () => setModal(null), draft, restoreDraft, discardDraft,
    audio, audioBusy, loadAudio, clearAudio, onsets, playing, rate, setRate, viewOffset, setViewOffset, duration, loop, setLoop,
    play, pause, toggle, seek, setSlowStopper: (fn) => { slowStop.current = fn; }, converted, bumpConverted,
  }), [hist, commit, undo, redo, resetAll, loadProject, selection, route, go, toasts, toast, logs, log, download, modal, draft, restoreDraft, discardDraft, audio, audioBusy, loadAudio, clearAudio, onsets, playing, rate, setRate, viewOffset, duration, loop, setLoop, play, pause, toggle, seek, converted, bumpConverted]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
