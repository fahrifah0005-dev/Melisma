import { useEffect, useRef, type ReactNode } from "react";
import { ROUTES, useStore, type Route } from "../state/store";
import { Lockup } from "./Logo";
import { DownloadModal, Toasts } from "./ui";
import { countWords } from "../engine/types";
import { VERSION } from "../version";
import { cn } from "../utils/cn";

export const NAV: Record<Route, { label: string; hint: string }> = {
  studio: { label: "Studio", hint: "Overview of the loaded project" },
  konverter: { label: "Konverter", hint: "Convert between karaoke formats" },
  autosync: { label: "Auto-Sync", hint: "Estimate word timing" },
  ai: { label: "Sinkron AI", hint: "On-device forced alignment" },
  whisper: { label: "Impor AI", hint: "Import Whisper JSON" },
  lyrics: { label: "Cari Lirik", hint: "Search lyric databases (network)" },
  preview: { label: "Preview", hint: "Karaoke stage and Mode Edit" },
  editor: { label: "Editor", hint: "Per-word timeline" },
  validator: { label: "Pemeriksaan", hint: "Validate and autofix" },
};

export function Shell({ children }: { children: ReactNode }) {
  const s = useStore();
  const { route, go, doc, name, audio, logs, draft, restoreDraft, discardDraft, converted, edits, undo, redo } = s;
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [undo, redo]);

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = ROUTES.indexOf(route);
    let n = i;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") n = (i + 1) % ROUTES.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") n = (i - 1 + ROUTES.length) % ROUTES.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = ROUTES.length - 1;
    else return;
    e.preventDefault();
    go(ROUTES[n]);
    requestAnimationFrame(() => tabsRef.current?.querySelector<HTMLElement>(`#tab-${ROUTES[n]}`)?.focus());
  };

  return (
    <div className="min-h-full min-[1080px]:grid min-[1080px]:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#panel" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:bg-accent focus:px-3 focus:py-2 focus:text-ink-0">Skip to content</a>
      <aside className="flex min-w-0 flex-col border-b border-rule bg-ink-1 min-[1080px]:sticky min-[1080px]:top-0 min-[1080px]:h-screen min-[1080px]:border-b-0 min-[1080px]:border-r">
        <div className="flex items-center justify-between px-4 py-3 min-[1080px]:px-5 min-[1080px]:py-6">
          <Lockup />
          <span className="chip min-[1080px]:hidden">{VERSION}</span>
        </div>
        <div ref={tabsRef} role="tablist" aria-label="Sections" aria-orientation="vertical" onKeyDown={onTabKey}
          className="strip flex border-t border-rule min-[1080px]:flex-col min-[1080px]:overflow-visible min-[1080px]:border-t-0 min-[1080px]:py-1">
          {ROUTES.map((r, i) => (
            <button key={r} id={`tab-${r}`} role="tab" aria-selected={route === r} aria-controls="panel" tabIndex={route === r ? 0 : -1} className="nav-tab" onClick={() => { go(r); requestAnimationFrame(() => document.getElementById("panel")?.focus({ preventScroll: true })); }} title={NAV[r].hint}>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <span>{NAV[r].label}</span>
            </button>
          ))}
        </div>
        <div className="mt-auto hidden min-h-0 flex-col gap-4 border-t border-rule px-5 py-4 min-[1080px]:flex">
          <div>
            <div className="eyebrow mb-1.5">Telemetry</div>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
              <dt className="text-paper-3">Network</dt><dd className="m-0 text-paper-2">idle</dd>
              <dt className="text-paper-3">Audio</dt><dd className="m-0 truncate text-paper-2">{audio ? "loaded" : "none"}</dd>
              <dt className="text-paper-3">Edits</dt><dd className="m-0 text-paper-2">{edits}</dd>
              <dt className="text-paper-3">Converted</dt><dd className="m-0 text-paper-2">{converted} files</dd>
            </dl>
          </div>
          <div className="min-h-0">
            <div className="eyebrow mb-1.5">Status log</div>
            <ol className="m-0 list-none space-y-1 p-0 text-[11.5px] leading-snug text-paper-3" aria-label="Status log">
              {logs.length === 0 && <li>No events yet.</li>}
              {logs.slice(0, 4).map((l, i) => (
                <li key={i} className="line-clamp-2"><span className="mono mr-1.5 text-paper-3">{l.t}</span><span className={i === 0 ? "text-paper-2" : ""}>{l.msg}</span></li>
              ))}
            </ol>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
        <div className="strip flex items-center gap-4 border-b border-rule bg-ink-0 px-4 py-2 text-[12px] sm:px-6">
          <span className="mono shrink-0 text-paper">{name}</span>
          <span className="mono shrink-0 text-paper-3">{doc.lines.length} lines</span>
          <span className="mono shrink-0 text-paper-3">{countWords(doc)} words</span>
          <span className="mono shrink-0 text-paper-3">{doc.timing === "word" ? "word timing" : "line timing"}</span>
          <span className="mono shrink-0 text-paper-3">{audio ? audio.name : "no audio"}</span>
          <span className="ml-auto shrink-0 chip">Local only</span>
        </div>

        {draft && (
          <div className="flex flex-wrap items-center gap-3 border-b border-rule-2 bg-ink-2 px-4 py-2.5 text-[13px] sm:px-6" role="region" aria-label="Draft found">
            <span className="min-w-0 flex-1 text-paper-2">A draft of <span className="mono text-paper">{draft.name}</span> from {new Date(draft.savedAt).toLocaleString()} is stored in this browser.</span>
            <button className="btn btn-sm btn-primary" onClick={restoreDraft}>Restore draft</button>
            <button className="btn btn-sm" onClick={discardDraft}>Discard draft</button>
          </div>
        )}

        <main id="panel" role="tabpanel" aria-labelledby={`tab-${route}`} tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 min-[1080px]:px-8 min-[1080px]:py-8">
          {children}
        </main>

        <footer className={cn("flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-rule px-4 py-3 text-[11.5px] text-paper-3 sm:px-6 min-[1080px]:px-8")}>
          <span className="mono">Melisma Studio {VERSION}</span>
          <span>MIT license</span>
          <span>Lyrics and audio stay on this device. Network is used only by Cari Lirik and the translation panel.</span>
          <span className="mono min-[1080px]:ml-auto">{converted} files converted in this browser</span>
        </footer>
      </div>
      <DownloadModal />
      <Toasts />
    </div>
  );
}
