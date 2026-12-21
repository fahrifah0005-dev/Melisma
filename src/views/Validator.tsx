import { useMemo, useState } from "react";
import { useStore } from "../state/store";
import { Notice, PageHead, Panel, Stat, Tag } from "../components/ui";
import { autofix, summarize, validate } from "../engine/validate";
import { FORMATS, serialize } from "../engine/convert";
import { buildFlawedDoc } from "../engine/sample";
import { fmtClock } from "../engine/timefmt";
import type { Format } from "../engine/types";
import { IconDownload } from "../components/Icons";
import { cn } from "../utils/cn";

export function Validator() {
  const { doc, name, commit, loadProject, download, toast, seek, go } = useStore();
  const [fmt, setFmt] = useState<Format>("ttml");
  const issues = useMemo(() => validate(doc), [doc]);
  const sum = summarize(issues);
  const fixed = useMemo(() => autofix(doc), [doc]);
  const fixable = issues.filter((i) => i.fixable).length;

  const apply = () => {
    commit("Safe autofix", fixed.doc);
    toast(`Autofix applied to the project: ${fixed.fixes.join(" ")} Undo is available.`);
  };
  const save = () => {
    const info = FORMATS.find((f) => f.id === fmt)!;
    const base = name.replace(/\.[^.]+$/, "");
    download(`${base}_fixed.${info.ext}`, serialize(fixed.doc, fmt), info.mime);
  };

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHead no="09 | Pemeriksaan" title="Validate the project" lead="Finds overlaps, zero-length and empty words, line windows that do not contain their words, and suspicious gaps. Safe autofix trims ends and removes empties. It never moves a word start."
        aside={<button className="btn" onClick={() => { loadProject(buildFlawedDoc(), "flawed_example.ttml"); toast("Loaded a deliberately damaged example with an overlap, a zero-length word and a long gap."); }}>Load flawed example</button>} />

      <div className="mb-6 grid grid-cols-3 border border-rule bg-ink-1">
        <Stat label="Errors" value={sum.error} accent={sum.error > 0} />
        <Stat label="Warnings" value={sum.warn} />
        <Stat label="Notes" value={sum.info} />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={!fixable} onClick={apply}>Apply safe autofix ({fixable})</button>
        <select className="field !w-auto" value={fmt} onChange={(e) => setFmt(e.target.value as Format)} aria-label="Format for the fixed file">
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <button className="btn" onClick={save} disabled={!doc.lines.length}><IconDownload />Download fixed file</button>
      </div>

      {fixable > 0 && <div className="mb-6"><Notice>Autofix would do this: {fixed.fixes.join(" ")}</Notice></div>}

      <Panel title={`Findings | ${issues.length}`} bodyClass="p-0">
        {issues.length === 0 ? (
          <div className="p-4"><Notice>No findings in {name}. Open Editor to verify timing by ear.</Notice></div>
        ) : (
          <ul className="m-0 list-none p-0">
            {issues.map((it, i) => (
              <li key={i} className="tick-row flex flex-wrap items-center gap-3 px-4 py-2.5">
                <Tag kind={it.severity === "error" ? "net" : undefined}>{it.severity === "error" ? "error" : it.severity === "warn" ? "warning" : "note"}</Tag>
                <span className={cn("min-w-0 flex-1 text-[13px]", it.severity === "error" ? "text-paper" : "text-paper-2")}>{it.message}</span>
                <span className="mono text-[11px] text-paper-3">{it.fixable ? "autofix" : "manual"}</span>
                <button className="btn btn-sm btn-quiet" onClick={() => { seek(doc.lines[it.line].words[it.word ?? 0]?.begin ?? doc.lines[it.line].begin); go("editor"); }}>
                  Find in Editor {fmtClock(doc.lines[it.line].begin).slice(0, -4)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
