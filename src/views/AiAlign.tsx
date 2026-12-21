import { useState } from "react";
import { useStore } from "../state/store";
import { Notice, PageHead, Panel, Tag } from "../components/ui";
import { countWords } from "../engine/types";
import { cn } from "../utils/cn";

const MODELS = [
  { id: "w2v", name: "wav2vec2-base-960h", size: "about 91 MB", lang: "English only", note: "Use this for English lyrics. Indonesian lyrics are approximate: expect manual correction." },
  { id: "mms", name: "MMS-300M-1130", size: "about 190 MB", lang: "158 languages. Indonesian is not supported.", note: "Characters outside the model vocabulary are ignored and reported. Do not use for Indonesian." },
] as const;

export function AiAlign() {
  const { doc, audio, go } = useStore();
  const [model, setModel] = useState<(typeof MODELS)[number]["id"]>("w2v");
  const m = MODELS.find((x) => x.id === model)!;
  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="04 | Sinkron AI" title="On-device forced alignment" lead="Wav2vec2 CTC with Viterbi, aligned against the lyrics you already have. This is forced alignment, not speech recognition: it never guesses what is sung. Models download once and run locally." />

      <div className="mb-6"><Notice tone="warn">Status in this build: the interface and the honesty rules are present, but the CTC runtime (transformers.js) is not bundled, so nothing can be downloaded or run from this page. Use Impor AI with whisper.cpp JSON, or Auto-Sync, until the engine is wired.</Notice></div>

      <div className="mb-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Panel title="Model" right={<Tag>download labeled by size</Tag>}>
          <div role="radiogroup" aria-label="Alignment model" className="grid gap-2">
            {MODELS.map((x) => (
              <button key={x.id} role="radio" aria-checked={model === x.id} onClick={() => setModel(x.id)} className={cn("min-h-[64px] border p-3 text-left", model === x.id ? "border-accent bg-ink-2" : "border-rule-2 bg-ink-1 hover:bg-ink-2")}>
                <span className="flex flex-wrap items-baseline justify-between gap-2"><span className="mono text-[13px]">{x.name}</span><span className="mono text-[11px] text-paper-3">{x.size}</span></span>
                <span className="block text-[12px] text-paper-2">{x.lang}</span>
              </button>
            ))}
          </div>
          <p className="mb-0 mt-3 text-[12.5px] text-paper-2">{m.note}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled title="Runtime not bundled in this build">Download model ({m.size})</button>
            <button className="btn" disabled>Align lyrics to audio</button>
          </div>
        </Panel>

        <Panel title="Preconditions">
          <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-4 gap-y-2.5 text-[13px]">
            <dt className="eyebrow pt-0.5">Lyrics</dt><dd className="m-0 text-paper-2">{doc.lines.length} lines, {countWords(doc)} words in the project</dd>
            <dt className="eyebrow pt-0.5">Audio</dt><dd className="m-0 text-paper-2">{audio ? audio.name : "none loaded (load in Auto-Sync, Preview or Editor)"}</dd>
            <dt className="eyebrow pt-0.5">Model</dt><dd className="m-0 text-paper-2">not downloaded</dd>
            <dt className="eyebrow pt-0.5">Upload</dt><dd className="m-0 text-paper-2">Nothing is ever uploaded. After the one-time model download, alignment runs offline.</dd>
          </dl>
        </Panel>
      </div>

      <Panel title="Indonesian lyrics | lirik berbahasa Indonesia">
        <p className="m-0 max-w-[70ch] text-[13px] leading-relaxed text-paper-2">The MMS model does not support Indonesian, and Melisma does not pretend otherwise. For Indonesian: align with wav2vec2 (English) and correct by hand, import whisper.cpp JSON in Impor AI, or time the words manually in Editor.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={() => go("whisper")}>Open Impor AI</button>
          <button className="btn" onClick={() => go("autosync")}>Open Auto-Sync</button>
          <button className="btn" onClick={() => go("editor")}>Open Editor</button>
        </div>
      </Panel>
    </div>
  );
}
