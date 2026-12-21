import { useEffect, useMemo, useState } from "react";
import { getPos, useStore } from "../state/store";
import { Kbd, Notice, Panel, Tag } from "./ui";
import { IconDownload, IconRedo, IconUndo } from "./Icons";
import { FORMATS, serialize } from "../engine/convert";
import { validate } from "../engine/validate";
import { autoSplit, deleteWord, diffDocs, joinPrev, nudge, repairOverlaps, setWord, snapLine, snapWord, splitLine, splitWord, structureChanged, tightenGaps, type NudgeScope, type Sel } from "../engine/lyricedit";
import type { Format } from "../engine/types";
import { cn } from "../utils/cn";

export function WordCard({ l, w }: { l: number; w: number }) {
  const { doc, commit } = useStore();
  const word = doc.lines[l]?.words[w];
  const [t, setT] = useState(word?.text ?? "");
  const [b, setB] = useState(String(word?.begin ?? 0));
  const [e, setE] = useState(String(word?.end ?? 0));
  if (!word) return null;
  const apply = (patch: { text?: string; begin?: number; end?: number }, label: string) => commit(label, setWord(doc, l, w, patch));
  const num = (s: string, fb: number) => { const n = parseInt(s, 10); return Number.isFinite(n) ? Math.max(0, n) : fb; };
  const field = "grid gap-1 text-[11px] text-paper-3";
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <label className={field}>Text
        <input className="field" value={t} onChange={(x) => setT(x.target.value)} onBlur={() => t.trim() && t !== word.text && apply({ text: t.trim() }, "Edit word text")} onKeyDown={(x) => x.key === "Enter" && (x.target as HTMLInputElement).blur()} />
      </label>
      <label className={field}>Start (ms)
        <input className="field" inputMode="numeric" value={b} onChange={(x) => setB(x.target.value)} onBlur={() => { const v = num(b, word.begin); if (v !== word.begin) apply({ begin: v }, "Set word start"); else setB(String(word.begin)); }} onKeyDown={(x) => x.key === "Enter" && (x.target as HTMLInputElement).blur()} />
      </label>
      <label className={field}>End (ms)
        <input className="field" inputMode="numeric" value={e} onChange={(x) => setE(x.target.value)} onBlur={() => { const v = num(e, word.end); if (v !== word.end) apply({ end: v }, "Set word end"); else setE(String(word.end)); }} onKeyDown={(x) => x.key === "Enter" && (x.target as HTMLInputElement).blur()} />
      </label>
      <label className={field}>Duration (ms)
        <input className="field" inputMode="numeric" defaultValue={word.end - word.begin} key={word.end - word.begin} onBlur={(x) => { const v = num(x.target.value, word.end - word.begin); if (v !== word.end - word.begin) apply({ end: word.begin + v }, "Set word duration"); }} onKeyDown={(x) => x.key === "Enter" && (x.target as HTMLInputElement).blur()} />
      </label>
    </div>
  );
}

export function EditDock() {
  const s = useStore();
  const { doc, original, commit, undo, redo, canUndo, canRedo, undoLabels, redoLabel, resetAll, selection, setSelection, onsets, audio, download, name, toast, setLoop, seek, edits } = s;
  const [scope, setScope] = useState<NudgeScope>("selection");
  const [stamp, setStamp] = useState<{ begin: number; end: number } | null>(null);
  const [compare, setCompare] = useState(false);
  const [maxWords, setMaxWords] = useState(8);
  const [fmt, setFmt] = useState<Format>("ttml");
  const primary: Sel | undefined = selection[0];
  const word = primary ? doc.lines[primary.l]?.words[primary.w] : undefined;
  const issues = useMemo(() => validate(doc), [doc]);
  const overlaps = issues.filter((i) => i.code === "overlap" || i.code === "line-overlap").length;
  const diff = useMemo(() => (compare ? diffDocs(doc, original) : []), [compare, doc, original]);
  const structural = compare && structureChanged(doc, original);

  const act = (label: string, d: typeof doc, nextSel?: Sel[]) => { commit(label, d); if (nextSel) setSelection(nextSel); };
  const doNudge = (d: number) => primary ? act(`Nudge ${d > 0 ? "+" : ""}${d} ms (${scope === "selection" ? "selection" : scope === "line" ? "whole line" : "to end"})`, nudge(doc, selection, d, scope)) : toast("Select a word on the stage first.", "err");
  const doDelete = () => { if (!primary) return; act("Delete word", deleteWord(doc, primary.l, primary.w), []); };
  const doSplit = () => { if (primary && primary.w > 0) act("Split line at word", splitLine(doc, primary.l, primary.w), [{ l: primary.l + 1, w: 0 }]); else toast("Select a word that is not first in its line to split there.", "err"); };
  const doJoin = () => { if (primary && primary.l > 0) { const n = doc.lines[primary.l - 1].words.length; act("Join line to previous", joinPrev(doc, primary.l), [{ l: primary.l - 1, w: n + primary.w }]); } else toast("Select a word in a line that has a line before it.", "err"); };
  const doSnapWord = () => { if (!primary) return; const r = snapWord(doc, primary.l, primary.w, onsets); if (r.moved) act("Snap word to onset", r.doc); else toast("No onset within 160 ms of this word start. Nothing moved.", "err"); };
  const doSnapLine = () => { if (!primary) return; const r = snapLine(doc, primary.l, onsets); if (r.count) act(`Snap line to onsets (${r.count})`, r.doc); else toast("No word in this line had an onset within 160 ms.", "err"); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const flat: Sel[] = doc.lines.flatMap((l, i) => l.words.map((_, j) => ({ l: i, w: j })));
      const idx = primary ? flat.findIndex((f) => f.l === primary.l && f.w === primary.w) : -1;
      if (e.key === "ArrowRight" && flat.length) { e.preventDefault(); setSelection([flat[Math.min(flat.length - 1, idx + 1)]]); }
      else if (e.key === "ArrowLeft" && flat.length) { e.preventDefault(); setSelection([flat[Math.max(0, idx < 0 ? 0 : idx - 1)]]); }
      else if (e.key === "," && primary) doNudge(e.shiftKey ? -250 : -50);
      else if (e.key === "." && primary) doNudge(e.shiftKey ? 250 : 50);
      else if (e.key.toLowerCase() === "s" && primary) doSplit();
      else if (e.key.toLowerCase() === "j" && primary) doJoin();
      else if ((e.key === "Delete" || e.key === "Backspace") && primary) { e.preventDefault(); doDelete(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const hasAudio = onsets.length > 0;
  const sm = "btn btn-sm";
  const sec = "eyebrow mb-2";
  return (
    <Panel title="Mode Edit" right={<><Tag>{edits} edit(s)</Tag>{overlaps > 0 && <Tag kind="net">{overlaps} overlap warning(s)</Tag>}</>} className="mt-6">
      <div className="grid gap-5">
        <div>
          <div className={sec}>History</div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={sm} disabled={!canUndo} onClick={undo} title={canUndo ? `Undo: ${undoLabels[0]}` : "Nothing to undo"}><IconUndo />Undo{canUndo && <span className="chip ml-1">{undoLabels.length}</span>}</button>
            <button className={sm} disabled={!canRedo} onClick={redo} title={redoLabel ? `Redo: ${redoLabel}` : "Nothing to redo"}><IconRedo />Redo</button>
            <button className={sm} disabled={!canUndo} onClick={resetAll}>Reset all</button>
            <button className={cn(sm, compare && "btn-on")} aria-pressed={compare} onClick={() => setCompare((c) => !c)}>Compare with original</button>
            <span className="text-[12px] text-paper-3">{canUndo ? `Last: ${undoLabels[0]}` : "No edits yet. Drafts save to this browser."}</span>
          </div>
          {compare && (
            <div className="strip mt-2 flex gap-1.5 pb-1" aria-label="Differences from the original">
              {structural && <Notice>Lines or words were split, joined or deleted, so per-word comparison is unavailable. Use Reset all to return to the original.</Notice>}
              {!structural && diff.length === 0 && <span className="text-[12px] text-paper-3">No differences from the original.</span>}
              {diff.map((d) => <button key={`${d.l}_${d.w}`} className="chip min-h-[40px] shrink-0 bg-transparent hover:bg-ink-2" onClick={() => { setSelection([{ l: d.l, w: d.w }]); seek(doc.lines[d.l].words[d.w].begin); }}>{d.text} {d.dBegin >= 0 ? "+" : ""}{d.dBegin} / {d.dEnd >= 0 ? "+" : ""}{d.dEnd}</button>)}
            </div>
          )}
        </div>

        <div>
          <div className={sec}>Selection {selection.length > 1 ? `(${selection.length} words)` : ""}</div>
          {selection.length === 0 ? (
            <Notice>Click a word on the stage to select it. Shift-click extends within a line, Ctrl-click toggles. Arrow keys step word by word.</Notice>
          ) : (
            <>
              <div className="strip mb-3 flex gap-1.5 pb-1">
                {selection.slice(0, 40).map((x) => <span key={`${x.l}_${x.w}`} className="chip shrink-0 text-paper">{doc.lines[x.l]?.words[x.w]?.text}</span>)}
              </div>
              {selection.length === 1 && word && <WordCard key={`${primary!.l}_${primary!.w}_${word.begin}_${word.end}_${word.text}`} l={primary!.l} w={primary!.w} />}
            </>
          )}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <div className={sec}>Nudge and stamp</div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <select className="field !w-auto" value={scope} onChange={(e) => setScope(e.target.value as NudgeScope)} aria-label="Nudge scope">
                <option value="selection">Selection only</option><option value="line">Whole line</option><option value="toEnd">To end of song</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {[-250, -50, 50, 250].map((d) => <button key={d} className={sm} disabled={!primary} onClick={() => doNudge(d)}>{d > 0 ? "+" : ""}{d} ms</button>)}
              <button className={sm} disabled={!word} onClick={() => word && setStamp({ begin: word.begin, end: word.end })}>Copy stamp</button>
              <button className={sm} disabled={!word || !stamp} onClick={() => primary && stamp && act("Paste stamp", setWord(doc, primary.l, primary.w, { begin: stamp.begin, end: stamp.end }))} title={stamp ? `${stamp.begin} to ${stamp.end} ms` : "Copy a stamp first"}>Paste stamp</button>
            </div>
            <p className="mb-0 mt-2 text-[11.5px] text-paper-3"><Kbd>,</Kbd> <Kbd>.</Kbd> nudge 50 ms, with <Kbd>Shift</Kbd> 250 ms.</p>
          </div>
          <div>
            <div className={sec}>Structure</div>
            <div className="flex flex-wrap gap-2">
              <button className={sm} disabled={!primary} onClick={doSplit}>Split line here <Kbd>S</Kbd></button>
              <button className={sm} disabled={!primary} onClick={doJoin}>Join to previous <Kbd>J</Kbd></button>
              <button className={sm} disabled={!primary} onClick={() => primary && act("Split word", splitWord(doc, primary.l, primary.w, getPos() - s.viewOffset), [])}>Split word at playhead</button>
              <button className={sm} disabled={!primary} onClick={doDelete}>Delete word <Kbd>Del</Kbd></button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[12px] text-paper-2">Max words per line
                <select className="field !w-20" value={maxWords} onChange={(e) => setMaxWords(+e.target.value)}>{[4, 5, 6, 8, 10, 12].map((n) => <option key={n}>{n}</option>)}</select>
              </label>
              <button className={sm} onClick={() => { const d = autoSplit(doc, maxWords); if (d.lines.length === doc.lines.length) toast(`No line has more than ${maxWords} words. Nothing split.`, "err"); else act(`Auto-split long lines (${d.lines.length - doc.lines.length} new)`, d, []); }}>Auto-split long lines</button>
            </div>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <div className={sec}>Onsets {hasAudio ? `(${onsets.length} detected, estimasi)` : ""}</div>
            <div className="flex flex-wrap gap-2">
              <button className={sm} disabled={!primary || !hasAudio} onClick={doSnapWord}>Snap word</button>
              <button className={sm} disabled={!primary || !hasAudio} onClick={doSnapLine}>Snap line</button>
              <button className={sm} disabled={!word} onClick={() => word && setLoop({ a: Math.max(0, word.begin - 200), b: word.end + 300 })}>Loop word</button>
              <button className={sm} onClick={() => setLoop(null)}>Clear loop</button>
            </div>
            {!hasAudio && <p className="mb-0 mt-2 text-[11.5px] text-paper-3">Snapping needs decoded audio. {audio ? "This file could not be decoded." : "Load an audio file above."}</p>}
          </div>
          <div>
            <div className={sec}>Repair and export</div>
            <div className="flex flex-wrap items-center gap-2">
              <button className={sm} onClick={() => act("Repair overlaps", repairOverlaps(doc))}>Repair overlaps</button>
              <button className={sm} onClick={() => act("Tighten gaps", tightenGaps(doc))}>Tighten gaps over 400 ms</button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select className="field !w-auto" value={fmt} onChange={(e) => setFmt(e.target.value as Format)} aria-label="Export format">{FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
              <button className={sm} onClick={() => { const i = FORMATS.find((f) => f.id === fmt)!; download(`${name.replace(/\.[^.]+$/, "")}_edit.${i.ext}`, serialize(doc, fmt), i.mime); }}><IconDownload />Export</button>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
