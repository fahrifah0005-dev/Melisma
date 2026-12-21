import { type Doc, reindex } from "./types";

export type Severity = "error" | "warn" | "info";

export interface Issue {
  severity: Severity;
  code: "empty-word" | "zero-duration" | "overlap" | "line-overlap" | "outside-line" | "gap" | "non-monotonic";
  line: number;
  word?: number;
  message: string;
  fixable: boolean;
}

export const GAP_MS = 2500;

export function validate(doc: Doc): Issue[] {
  const out: Issue[] = [];
  doc.lines.forEach((l, i) => {
    const n = i + 1;
    if (l.end <= l.begin) out.push({ severity: "error", code: "zero-duration", line: i, message: `Line ${n} has zero or negative duration (${l.begin} to ${l.end} ms).`, fixable: false });
    const next = doc.lines[i + 1];
    if (next && next.begin < l.end - 1) out.push({ severity: "warn", code: "line-overlap", line: i, message: `Line ${n} ends ${l.end - next.begin} ms after line ${n + 1} begins.`, fixable: l.words.every((w) => w.end <= next.begin) });
    l.words.forEach((w, j) => {
      if (!w.text.trim()) out.push({ severity: "error", code: "empty-word", line: i, word: j, message: `Line ${n}, word ${j + 1} is empty.`, fixable: true });
      if (w.end <= w.begin) out.push({ severity: "error", code: "zero-duration", line: i, word: j, message: `Line ${n}, "${w.text}" has zero or negative duration.`, fixable: true });
      if (w.begin < l.begin - 1 || w.end > l.end + 1) out.push({ severity: "info", code: "outside-line", line: i, word: j, message: `Line ${n}, "${w.text}" lies outside its line window.`, fixable: true });
      const nx = l.words[j + 1];
      if (nx) {
        if (nx.begin < w.begin) out.push({ severity: "error", code: "non-monotonic", line: i, word: j, message: `Line ${n}: "${nx.text}" begins before "${w.text}". Words must be in time order.`, fixable: false });
        else if (nx.begin < w.end - 1) out.push({ severity: "warn", code: "overlap", line: i, word: j, message: `Line ${n}: "${w.text}" overlaps "${nx.text}" by ${w.end - nx.begin} ms.`, fixable: true });
        else if (nx.begin - w.end > GAP_MS) out.push({ severity: "warn", code: "gap", line: i, word: j, message: `Line ${n}: ${nx.begin - w.end} ms of silence between "${w.text}" and "${nx.text}".`, fixable: false });
      }
    });
  });
  return out;
}

export function summarize(issues: Issue[]) {
  return {
    error: issues.filter((x) => x.severity === "error").length,
    warn: issues.filter((x) => x.severity === "warn").length,
    info: issues.filter((x) => x.severity === "info").length,
  };
}

/** Safe autofix: never changes a word start. Only trims ends, removes empty words, widens line windows. */
export function autofix(doc: Doc): { doc: Doc; fixes: string[] } {
  const fixes: string[] = [];
  let removed = 0, trimmed = 0, extended = 0, widened = 0, lineTrim = 0;
  const lines = doc.lines.map((l, i) => {
    let words = l.words.filter((w) => {
      if (!w.text.trim()) { removed++; return false; }
      return true;
    });
    words = words.map((w, j) => {
      const nx = words[j + 1];
      let end = w.end;
      if (nx && nx.begin >= w.begin && end > nx.begin) { end = Math.max(w.begin, nx.begin); trimmed++; }
      if (end <= w.begin) {
        const room = nx ? nx.begin - w.begin : 80;
        const e2 = w.begin + Math.min(80, Math.max(0, room));
        if (e2 > w.begin) { end = e2; extended++; }
      }
      return end === w.end ? w : { ...w, end };
    });
    let begin = l.begin, end = l.end;
    if (words.length) {
      const wb = Math.min(...words.map((w) => w.begin));
      const we = Math.max(...words.map((w) => w.end));
      if (wb < begin || we > end) { begin = Math.min(begin, wb); end = Math.max(end, we); widened++; }
    }
    const next = doc.lines[i + 1];
    if (next && end > next.begin && (!words.length || words.every((w) => w.end <= next.begin)) && next.begin > begin) { end = next.begin; lineTrim++; }
    return { ...l, begin, end, words };
  });
  if (removed) fixes.push(`Removed ${removed} empty word(s).`);
  if (trimmed) fixes.push(`Trimmed the end of ${trimmed} overlapping word(s).`);
  if (extended) fixes.push(`Gave ${extended} zero-duration word(s) a short end (max 80 ms, never past the next word).`);
  if (widened) fixes.push(`Widened ${widened} line window(s) to contain their words.`);
  if (lineTrim) fixes.push(`Trimmed ${lineTrim} line end(s) that overlapped the next line.`);
  if (!fixes.length) fixes.push("Nothing to fix automatically.");
  return { doc: reindex({ ...doc, lines }, true), fixes };
}
