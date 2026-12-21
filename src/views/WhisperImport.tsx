import { useState } from "react";
import { useStore } from "../state/store";
import { FileButton, Notice, PageHead, Panel, Progress, Stat } from "../components/ui";
import { alignWhisper, parseWhisperJson } from "../engine/whisper";
import { countWords, type Doc } from "../engine/types";

export function WhisperImport() {
  const { doc, commit, go, toast } = useStore();
  const [text, setText] = useState("");
  const [res, setRes] = useState<{ doc: Doc; matched: number; total: number; whisperWords: number } | null>(null);

  const run = () => {
    const p = parseWhisperJson(text);
    if (!p.ok) { toast(p.error ?? "Could not read the Whisper JSON.", "err"); setRes(null); return; }
    if (!doc.lines.length) { toast("The project has no lyrics. Load a file in Konverter first, then import.", "err"); return; }
    const a = alignWhisper(doc, p.words);
    setRes({ ...a, whisperWords: p.words.length });
  };

  const apply = (to: "preview" | "editor") => {
    if (!res) return;
    commit("Import Whisper JSON", res.doc);
    toast(`Whisper timing applied to ${res.matched} of ${res.total} words; the rest were interpolated. Opened ${to === "preview" ? "Preview" : "Editor"}.`);
    go(to);
  };

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="05 | Impor AI" title="Import Whisper JSON" lead="Align whisper.cpp word output to the lyrics you already have. Words are matched in order by normalized text. Whisper JSON is the best path for non-English and melismatic vocals." />
      <div className="mb-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel title="Whisper JSON" right={<FileButton className="btn-sm" accept=".json,application/json,text/plain" onFile={async (f) => setText(await f[0].text())}>Choose file</FileButton>}>
          <textarea className="field" style={{ minHeight: 220 }} value={text} onChange={(e) => setText(e.target.value)} placeholder='Paste JSON from whisper.cpp with word timestamps (--output-json-full), or {"segments":[{"words":[{"word":"...","start":1.2,"end":1.6}]}]}' aria-label="Whisper JSON" />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={!text.trim()} onClick={run}>Align to project</button>
          </div>
        </Panel>
        <Panel title="How matching works">
          <ul className="m-0 list-disc space-y-2 pl-5 text-[13px] text-paper-2">
            <li>Whisper tokens are merged into words, then compared with your lyric words in order, ignoring case and punctuation.</li>
            <li>Words with no match are spread evenly between matched neighbours. They are estimates; check them in Editor.</li>
            <li>Whisper is not run here. This page only reads its output, locally.</li>
            <li>Project: {doc.lines.length} lines, {countWords(doc)} words.</li>
          </ul>
        </Panel>
      </div>
      {res ? (
        <Panel title="Result" right={<><button className="btn btn-sm btn-primary" onClick={() => apply("preview")}>Apply, open Preview</button><button className="btn btn-sm" onClick={() => apply("editor")}>Apply, open Editor</button></>} bodyClass="p-0">
          <div className="grid grid-cols-3 border-b border-rule">
            <Stat label="Whisper words" value={res.whisperWords} />
            <Stat label="Matched" value={`${res.matched} / ${res.total}`} accent />
            <Stat label="Interpolated" value={res.total - res.matched} hint="estimasi" />
          </div>
          <div className="p-4"><Progress value={res.total ? res.matched / res.total : 0} label="Share of words matched" /></div>
        </Panel>
      ) : (
        <Notice>Paste Whisper JSON and press Align to project. The result appears here before anything is applied.</Notice>
      )}
    </div>
  );
}
