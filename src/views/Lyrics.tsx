import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useStore } from "../state/store";
import { Notice, PageHead, Panel, Tag } from "../components/ui";
import { IconSearch } from "../components/Icons";
import { parseAny } from "../engine/convert";
import { cn } from "../utils/cn";

interface Hit { id: number; trackName: string; artistName: string; albumName: string; duration: number; instrumental: boolean; plainLyrics: string | null; syncedLyrics: string | null }
const HKEY = "melisma.lyrics.history.v1";

function mark(text: string, q: string): ReactNode {
  const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((p, i) => (i % 2 ? <mark key={i} className="bg-transparent text-accent underline decoration-accent/50 underline-offset-2">{p}</mark> : p));
}

export function Lyrics() {
  const { loadProject, go, toast } = useStore();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [hist, setHist] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; } });
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const search = async (term = q) => {
    const t = term.trim();
    if (!t) return;
    setBusy(true);
    setDone(null);
    try {
      const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(t)}`);
      if (!r.ok) throw new Error(`LRCLIB answered with status ${r.status}.`);
      const j = (await r.json()) as Hit[];
      setHits(Array.isArray(j) ? j : []);
      setSel(0);
      setDone(t);
      const nh = [t, ...hist.filter((h) => h !== t)].slice(0, 8);
      setHist(nh);
      try { localStorage.setItem(HKEY, JSON.stringify(nh)); } catch { /* storage unavailable */ }
    } catch (e) {
      toast(`Search failed: ${e instanceof Error ? e.message : "network error"} Check your connection and try again.`, "err");
    } finally {
      setBusy(false);
    }
  };

  const use = (h: Hit) => {
    if (!h.syncedLyrics) { toast("This result has plain lyrics only, with no times. Pick a result that shows synced lyrics.", "err"); return; }
    const r = parseAny(h.syncedLyrics);
    if (!r.ok) { toast(r.error ?? "Could not parse the synced lyrics.", "err"); return; }
    const doc = { ...r.doc, title: h.trackName, artist: h.artistName };
    loadProject(doc, `${h.artistName} - ${h.trackName}.lrc`.replace(/[\\/:*?"<>|]/g, ""));
    if (r.format === "elrc") { toast(`Loaded word-synced lyrics: ${doc.lines.length} lines. Opened Preview.`); go("preview"); }
    else { toast(`Loaded line-synced lyrics: ${doc.lines.length} lines. Opened Auto-Sync to estimate word timing.`); go("autosync"); }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && hits[sel] && document.activeElement?.tagName !== "BUTTON" && document.activeElement?.tagName !== "INPUT") use(hits[sel]);
  };

  const cur = hits[sel];
  return (
    <div className="mx-auto max-w-[1180px]" onKeyDown={onKey}>
      <PageHead no="06 | Cari Lirik" title="Search synced lyrics" lead="Searches LRCLIB by title, artist or lyric text. No account and no key. This is the only room that needs the network."
        aside={<Tag kind="net">Network: sends your query to lrclib.net</Tag>} />

      <div className="mb-4"><Notice tone="warn">Pressing Search sends the text you typed to lrclib.net and nothing else. Your files and audio stay here. Unison and the AMLL TTML Database are not wired in this build.</Notice></div>

      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input className="field min-w-0 flex-1 !basis-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, artist or a line of lyrics" aria-label="Search query" />
        <button className="btn btn-primary" type="submit" disabled={busy || !q.trim()}><IconSearch />{busy ? "Searching" : "Search"}</button>
      </form>

      {hist.length > 0 && (
        <div className="strip mb-5 flex items-center gap-2" aria-label="Search history, stored in this browser">
          <span className="eyebrow shrink-0">History</span>
          {hist.map((h) => <button key={h} className="chip min-h-[40px] shrink-0 bg-transparent hover:bg-ink-2" onClick={() => { setQ(h); void search(h); }}>{h}</button>)}
          <button className="btn btn-quiet btn-sm shrink-0" onClick={() => { setHist([]); try { localStorage.removeItem(HKEY); } catch { /* ignore */ } }}>Clear history</button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title={done ? `Results | ${hits.length} for "${done}"` : "Results"} bodyClass="p-0">
          {hits.length === 0 ? (
            <div className="p-4"><Notice>{done ? "No results. Try fewer words or the artist name alone." : "Type a query and press Search. Use Up and Down to move through results."}</Notice></div>
          ) : (
            <ul ref={listRef} role="listbox" aria-label="Search results" className="scroll-y m-0 max-h-[520px] list-none p-0">
              {hits.map((h, i) => (
                <li key={h.id} role="option" aria-selected={i === sel} data-i={i} onClick={() => setSel(i)}
                  className={cn("tick-row cursor-pointer border-l-2 px-4 py-2.5", i === sel ? "border-l-accent bg-ink-2" : "border-l-transparent hover:bg-ink-2")}>
                  <div className="text-[13.5px]">{mark(h.trackName, done ?? "")}</div>
                  <div className="text-[12px] text-paper-3">{mark(h.artistName, done ?? "")} | {h.albumName || "no album"} | {Math.round(h.duration)} s</div>
                  <div className="mt-1 flex gap-1.5">{h.syncedLyrics && <Tag>synced</Tag>}{!h.syncedLyrics && <Tag>plain only</Tag>}{h.instrumental && <Tag>instrumental</Tag>}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={cur ? `${cur.trackName} | ${cur.artistName}` : "Lyrics"} right={cur && <button className="btn btn-sm btn-primary" onClick={() => use(cur)} disabled={!cur.syncedLyrics}>Use synced lyrics</button>}>
          {cur ? (
            <>
              <p className="mt-0 text-[12px] text-paper-3">LRCLIB returns line-synced LRC. Using it opens Auto-Sync to estimate word timing. Word-synced results open Preview directly.</p>
              <pre className="mono scroll-y m-0 max-h-[420px] whitespace-pre-wrap break-words text-[12px] leading-relaxed text-paper-2">{(cur.syncedLyrics ?? cur.plainLyrics ?? "No lyrics text.").slice(0, 4000)}</pre>
            </>
          ) : <Notice>Select a result to read it before loading.</Notice>}
        </Panel>
      </div>
    </div>
  );
}
