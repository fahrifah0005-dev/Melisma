import { useMemo, useRef, useState } from "react";
import { useStore } from "../state/store";
import { FileButton, Notice, PageHead, Panel, Tag } from "../components/ui";
import { FORMATS, convertText, parseAny } from "../engine/convert";
import { detect, type Detection } from "../engine/detect";
import { sampleTtml, SAMPLE_NAME } from "../engine/sample";
import { countWords, type Format } from "../engine/types";
import { cn } from "../utils/cn";
import { IconDownload } from "../components/Icons";

interface Item {
  id: number;
  name: string;
  text: string;
  det: Detection;
  offset: number;
  status: "ready" | "converted" | "error";
  message?: string;
  out?: { text: string; name: string; mime: string; warnings: string[]; fixes: string[] };
}

let uid = 1;

export function Converter() {
  const { loadProject, go, toast, download, bumpConverted } = useStore();
  const [items, setItems] = useState<Item[]>([]);
  const [target, setTarget] = useState<Format>("ttml");
  const [globalOffset, setGlobalOffset] = useState(0);
  const [fix, setFix] = useState(true);
  const [paste, setPaste] = useState("");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pasteDet = useMemo(() => (paste.trim() ? detect(paste) : null), [paste]);
  const info = FORMATS.find((f) => f.id === target)!;

  const add = (name: string, text: string) => setItems((q) => [...q, { id: uid++, name, text, det: detect(text), offset: 0, status: "ready" }]);

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      try { add(f.name, await f.text()); } catch { toast(`Could not read ${f.name}. Check that it is a text file.`, "err"); }
    }
  };

  const convertOne = (it: Item): Item => {
    try {
      const r = convertText(it.text, target, { offsetMs: globalOffset + it.offset, autofix: fix });
      if (!r.ok) return { ...it, status: "error", message: r.error ?? "Could not parse this file.", out: undefined };
      const base = it.name.replace(/\.[^.]+$/, "") || "lyrics";
      return { ...it, status: "converted", message: undefined, out: { text: r.text, name: `${base}_${target}.${info.ext}`, mime: info.mime, warnings: r.warnings, fixes: r.fixes } };
    } catch (e) {
      return { ...it, status: "error", message: "Unexpected failure: " + (e instanceof Error ? e.message : String(e)) };
    }
  };

  const convertAll = () => {
    if (!items.length) { toast("Queue is empty. Drop a file, paste text, or load the example.", "err"); return; }
    const next = items.map(convertOne);
    setItems(next);
    const ok = next.filter((i) => i.status === "converted").length;
    bumpConverted(ok);
    toast(`Converted ${ok} of ${next.length} item(s) to ${info.label}. Use Download on each row.`, ok === next.length ? "ok" : "err");
  };

  const useInProject = (it: Item) => {
    const r = parseAny(it.text);
    if (!r.ok) { toast(r.error ?? "Could not parse this file.", "err"); return; }
    loadProject(r.doc, it.name);
    toast(`Loaded ${it.name} as the project: ${r.doc.lines.length} lines, ${countWords(r.doc)} words. Open Preview or Editor.`);
  };

  const patch = (id: number, p: Partial<Item>) => setItems((q) => q.map((i) => (i.id === id ? { ...i, ...p, ...(p.offset !== undefined ? { out: undefined, status: i.status === "error" ? "error" : "ready" } : {}) } : i)));

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="02 | Konverter" title="Convert between karaoke formats" lead="Drop files or paste text. The format is read from the content, with a confidence score and the reasons. Everything runs in this browser." />

      <div className="mb-6 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <div
            role="button" tabIndex={0} aria-label="Drop files here or press Enter to choose files"
            className={cn("flex min-h-[150px] cursor-pointer flex-col items-center justify-center gap-3 border border-dashed bg-ink-1 p-6 text-center transition-colors", drag ? "border-accent bg-ink-2" : "border-rule-2")}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(Array.from(e.dataTransfer.files)); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current?.click(); } }}
            onClick={() => fileRef.current?.click()}
          >
            <input ref={fileRef} type="file" hidden multiple accept=".ttml,.xml,.lrc,.yrc,.ass,.ssa,.txt,text/*" onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            <span className="display text-[22px]">Drop lyric files here</span>
            <span className="text-[12.5px] text-paper-3">TTML, LRC, eLRC, YRC, ASS. Several files at once is fine. Seret berkas ke sini atau tekan Enter.</span>
          </div>

          <Panel title="Paste text" right={pasteDet && <Tag>{pasteDet.format === "unknown" ? "format unknown" : `${pasteDet.format.toUpperCase()} | ${Math.round(pasteDet.confidence * 100)}%`}</Tag>}>
            <textarea className="field" placeholder="Paste TTML, LRC, eLRC, YRC or ASS content" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Paste lyric text" />
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn" disabled={!paste.trim()} onClick={() => { add("pasted.txt", paste); setPaste(""); }}>Add to queue</button>
              <button className="btn" onClick={() => add(SAMPLE_NAME, sampleTtml())}>Load bundled example</button>
              <FileButton accept=".ttml,.xml,.lrc,.yrc,.ass,.ssa,.txt,text/*" multiple onFile={(f) => void addFiles(f)}>Choose files</FileButton>
            </div>
          </Panel>
        </div>

        <Panel title="Output">
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-[12px] text-paper-2">Target format
              <select className="field" value={target} onChange={(e) => { setTarget(e.target.value as Format); setItems((q) => q.map((i) => ({ ...i, status: i.status === "error" ? "error" : "ready", out: undefined }))); }}>
                {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              <span className="text-paper-3">{info.note}</span>
            </label>
            <label className="grid gap-1.5 text-[12px] text-paper-2">Global offset (ms, positive delays lyrics)
              <input className="field" type="number" step={10} value={globalOffset} onChange={(e) => setGlobalOffset(parseInt(e.target.value || "0", 10) || 0)} />
            </label>
            <label className="flex min-h-[40px] items-start gap-3 text-[13px] text-paper-2">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[#ea5a3a]" checked={fix} onChange={(e) => setFix(e.target.checked)} />
              <span>Safe autofix: trims overlapping word ends, removes empty words. Never moves a word start.</span>
            </label>
            <button className="btn btn-primary" onClick={convertAll}>Convert queue ({items.length})</button>
            {items.length > 0 && <button className="btn btn-quiet" onClick={() => setItems([])}>Clear queue</button>}
          </div>
        </Panel>
      </div>

      <Panel title={`Queue | ${items.length} item(s)`} bodyClass="p-0">
        {items.length === 0 ? (
          <div className="p-4"><Notice>The queue is empty. Drop a file above, paste text, or load the bundled example.</Notice></div>
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((it) => (
              <li key={it.id} className="tick-row grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono truncate text-[13px] text-paper">{it.name}</span>
                    <Tag kind={it.status === "error" ? "net" : undefined}>{it.status === "ready" ? "ready" : it.status === "converted" ? "converted" : "error"}</Tag>
                    <Tag>{it.det.format === "unknown" ? "format unknown" : `${it.det.format.toUpperCase()} | confidence ${Math.round(it.det.confidence * 100)}%`}</Tag>
                  </div>
                  <details className="mt-1.5 text-[12px] text-paper-3">
                    <summary className="cursor-pointer py-1">Why this format</summary>
                    <ul className="m-0 mt-1 list-disc pl-5">{it.det.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                  </details>
                  {it.message && <p className="mb-0 mt-2 text-[12.5px] text-accent">{it.message}</p>}
                  {it.out?.warnings.map((w, i) => <p key={i} className="mb-0 mt-1.5 border-l-2 border-rule-2 pl-2 text-[12px] text-paper-2">{w}</p>)}
                  {it.out?.fixes.map((w, i) => <p key={i} className="mb-0 mt-1.5 border-l-2 border-paper-3 pl-2 text-[12px] text-paper-2">Autofix: {w}</p>)}
                </div>
                <div className="flex flex-wrap items-end gap-2 lg:justify-end">
                  <label className="grid gap-1 text-[11px] text-paper-3">Item offset (ms)
                    <input className="field !w-28" type="number" step={10} value={it.offset} onChange={(e) => patch(it.id, { offset: parseInt(e.target.value || "0", 10) || 0 })} aria-label={`Offset in milliseconds for ${it.name}`} />
                  </label>
                  <button className="btn" onClick={() => { const n = convertOne(it); setItems((q) => q.map((x) => (x.id === it.id ? n : x))); if (n.status === "converted") bumpConverted(1); }}>Convert</button>
                  <button className="btn" disabled={!it.out} onClick={() => it.out && download(it.out.name, it.out.text, it.out.mime)}><IconDownload />Download</button>
                  <button className="btn btn-quiet" onClick={() => useInProject(it)}>Use as project</button>
                  <button className="btn btn-quiet" onClick={() => setItems((q) => q.filter((x) => x.id !== it.id))}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {items.some((i) => i.status === "converted") && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" onClick={() => go("validator")}>Check with Pemeriksaan</button>
        </div>
      )}
    </div>
  );
}
