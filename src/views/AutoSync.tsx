import { useMemo, useState } from "react";
import { useStore } from "../state/store";
import { FileButton, Notice, PageHead, Panel, Progress, Stat, Tag } from "../components/ui";
import { detectOnsets, snapToOnsets, weightSpread, type SyncReport } from "../engine/autosync";
import { parseAny } from "../engine/convert";
import { countWords, type Doc } from "../engine/types";
import { fmtClock } from "../engine/timefmt";
import { cn } from "../utils/cn";

export function AutoSync() {
  const { doc, audio, audioBusy, loadAudio, commit, go, toast } = useStore();
  const [src, setSrc] = useState<Doc | null>(null);
  const [paste, setPaste] = useState("");
  const [mode, setMode] = useState<"weights" | "onsets">("weights");
  const [sens, setSens] = useState(0.6);
  const [minWord, setMinWord] = useState(120);
  const [gap, setGap] = useState(30);
  const [rep, setRep] = useState<SyncReport | null>(null);
  const source = src ?? doc;
  const canOnsets = !!audio?.mono;

  const run = () => {
    try {
      const opts = { sensitivity: sens, minWordMs: minWord, gapMs: gap };
      if (!source.lines.length) { toast("The source has no lines. Paste LRC text below or load a project in Konverter.", "err"); return; }
      const spread = weightSpread(source, opts);
      if (mode === "onsets") {
        if (!audio?.mono) { toast("Onset mode needs decoded audio. Load an audio file first.", "err"); return; }
        const on = detectOnsets(audio.mono, audio.sampleRate, sens);
        const base = source.timing === "word" ? source : spread;
        setRep(snapToOnsets(base, on, opts));
      } else {
        setRep({ doc: spread, mode: "weights", totalWords: countWords(spread), snapped: 0, coverage: 0, onsetCount: 0 });
      }
    } catch (e) {
      toast("Auto-Sync failed: " + (e instanceof Error ? e.message : String(e)) + ". Try the syllable-weight mode.", "err");
    }
  };

  const send = (to: "preview" | "editor") => {
    if (!rep) return;
    commit(`Auto-Sync (${rep.mode === "onsets" ? "onsets" : "syllable weight"}, estimasi)`, rep.doc);
    toast(`Applied estimated word timing to the project. Opened ${to === "preview" ? "Preview" : "Editor"}; undo is available.`);
    go(to);
  };

  const sample = useMemo(() => rep?.doc.lines.slice(0, 6) ?? [], [rep]);

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="03 | Auto-Sync" title="Estimate word timing" lead={<>Two methods, both labeled <span className="mono text-paper">estimasi</span>. Syllable weight spreads words across each line window. Onsets snap word starts to energy peaks in your audio. Verify the result by ear in Editor.</>} />

      <div className="mb-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title="1 | Source lyrics" right={<Tag>{source.timing === "word" ? "word timing" : "line timing"}</Tag>}>
          <p className="mt-0 text-[13px] text-paper-2">Using <span className="mono text-paper">{src ? "pasted LRC" : "the current project"}</span>: {source.lines.length} lines, {countWords(source)} words.</p>
          <textarea className="field" placeholder="Optional: paste line-synced LRC text to use instead of the project" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Paste LRC text" />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" disabled={!paste.trim()} onClick={() => { const r = parseAny(paste); if (r.ok) { setSrc(r.doc); setRep(null); toast(`Source set from pasted text: ${r.doc.lines.length} lines.`); } else toast(r.error ?? "Could not parse the pasted text.", "err"); }}>Use pasted text</button>
            <button className="btn btn-quiet" disabled={!src} onClick={() => { setSrc(null); setRep(null); }}>Use current project</button>
          </div>
          <div className="mt-3"><Notice>Plain lyrics without times cannot be spread: Melisma does not invent line times. Use LRC, or search in Cari Lirik.</Notice></div>
        </Panel>

        <Panel title="2 | Method and audio">
          <div role="radiogroup" aria-label="Method" className="grid gap-2">
            {([["weights", "Syllable weight", "No audio needed. Words share each line window in proportion to vowel-group syllables."], ["onsets", "Onset envelope", "Needs decoded audio. Starts snap to energy onsets within a tolerance; the rest keep weight timing."]] as const).map(([k, t, d]) => (
              <button key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={cn("min-h-[56px] border p-3 text-left", mode === k ? "border-accent bg-ink-2" : "border-rule-2 bg-ink-1 hover:bg-ink-2")}>
                <span className="block text-[13.5px] font-medium">{t}</span>
                <span className="block text-[12px] text-paper-3">{d}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <FileButton accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg" onFile={(f) => void loadAudio(f[0])} disabled={audioBusy}>{audioBusy ? "Decoding" : audio ? "Replace audio" : "Load audio"}</FileButton>
            <span className="mono truncate text-[12px] text-paper-3">{audio ? `${audio.name} | ${fmtClock(audio.duration * 1000).slice(0, -4)}` : "no audio loaded"}</span>
          </div>
          {mode === "onsets" && !canOnsets && <div className="mt-3"><Notice tone="warn">Onset mode is selected but no decoded audio is loaded. Load an audio file or switch to syllable weight.</Notice></div>}
        </Panel>
      </div>

      <Panel className="mb-6" title="3 | Parameters">
        <div className="grid gap-x-8 gap-y-2 md:grid-cols-3">
          <label className="grid gap-0.5 text-[12px] text-paper-2">Sensitivity: <span className="mono text-paper">{sens.toFixed(2)}</span>
            <input className="range" type="range" min={0} max={1} step={0.05} value={sens} onChange={(e) => setSens(+e.target.value)} />
            <span className="text-paper-3">Higher picks more onsets. Onset mode only.</span>
          </label>
          <label className="grid gap-0.5 text-[12px] text-paper-2">Minimum word: <span className="mono text-paper">{minWord} ms</span>
            <input className="range" type="range" min={40} max={400} step={10} value={minWord} onChange={(e) => setMinWord(+e.target.value)} />
          </label>
          <label className="grid gap-0.5 text-[12px] text-paper-2">Gap between words: <span className="mono text-paper">{gap} ms</span>
            <input className="range" type="range" min={0} max={120} step={5} value={gap} onChange={(e) => setGap(+e.target.value)} />
          </label>
        </div>
        <div className="mt-3"><button className="btn btn-primary" onClick={run}>Run Auto-Sync</button></div>
      </Panel>

      {rep && (
        <Panel title="Result | estimasi" right={<><button className="btn btn-sm btn-primary" onClick={() => send("preview")}>Send to Preview</button><button className="btn btn-sm" onClick={() => send("editor")}>Send to Editor</button></>} bodyClass="p-0">
          <div className="grid grid-cols-2 border-b border-rule sm:grid-cols-4">
            <Stat label="Words" value={rep.totalWords} />
            <Stat label="Snapped to onsets" value={rep.mode === "onsets" ? `${rep.snapped}` : "0"} hint={rep.mode === "onsets" ? `of ${rep.totalWords} words` : "weights mode uses no audio"} />
            <Stat label="Coverage" value={`${Math.round(rep.coverage * 100)}%`} accent />
            <Stat label="Onsets found" value={rep.onsetCount} hint={rep.mode === "onsets" ? "energy peaks, estimasi" : "not used"} />
          </div>
          <div className="p-4">
            <Progress value={rep.coverage} label="Share of words snapped to an onset" />
            <p className="mb-3 mt-3 text-[12.5px] text-paper-3">{rep.mode === "onsets" ? `${Math.round(rep.coverage * 100)}% of words moved to a detected onset. The remaining words keep their weight-based start. Neither is verified.` : "Every word start is a weight-based estimate. Nothing was matched against audio."}</p>
            <div className="strip">
              <table className="mono w-full min-w-[520px] border-collapse text-[12px]">
                <tbody>
                  {sample.map((l, i) => (
                    <tr key={l.id} className="tick-row align-top">
                      <td className="w-10 py-1.5 text-paper-3">{String(i + 1).padStart(2, "0")}</td>
                      <td className="w-20 py-1.5 text-paper-3">{fmtClock(l.begin).slice(0, -4)}</td>
                      <td className="py-1.5 text-paper-2">{l.words.map((w) => `${w.text} ${w.begin}`).join(" | ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mb-0 mt-2 text-[11.5px] text-paper-3">First 6 lines shown. Word start times in ms.</p>
          </div>
        </Panel>
      )}
    </div>
  );
}
