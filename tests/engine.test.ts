import test from "node:test";
import assert from "node:assert/strict";
import { buildSampleDoc, sampleTtml, buildFlawedDoc } from "../src/engine/sample";
import { parseAny, convertText, serialize } from "../src/engine/convert";
import { detect } from "../src/engine/detect";
import { validate, autofix, summarize } from "../src/engine/validate";
import { weightSpread, detectOnsets } from "../src/engine/autosync";
import { splitLine, joinPrev, splitWord, nudge, autoSplit } from "../src/engine/lyricedit";
import { parseWhisperJson, alignWhisper } from "../src/engine/whisper";
import { wsola, slow4x, wordWindow } from "../src/engine/timestretch";
import { readTags } from "../src/engine/audiotags";
import { countWords } from "../src/engine/types";
import { parseClock, fmtClock } from "../src/engine/timefmt";
import { countSyllables } from "../src/engine/syllables";

const doc = buildSampleDoc();

test("time formats round trip", () => {
  assert.equal(parseClock("1:02.500"), 62500);
  assert.equal(parseClock("12.5s"), 12500);
  assert.equal(fmtClock(62500), "1:02.500");
  assert.ok(Number.isNaN(parseClock("abc")));
});

test("syllables by vowel groups", () => {
  assert.equal(countSyllables("syllable"), 3);
  assert.equal(countSyllables("the"), 1);
  assert.equal(countSyllables("..."), 0);
});

test("sample TTML parses to the same counts", () => {
  const r = parseAny(sampleTtml());
  assert.equal(r.ok, true);
  assert.equal(r.format, "ttml");
  assert.equal(r.doc.lines.length, doc.lines.length);
  assert.equal(countWords(r.doc), countWords(doc));
});

test("detect sniffs content, not extension", () => {
  assert.equal(detect(sampleTtml()).format, "ttml");
  assert.equal(detect(serialize(doc, "lrc")).format, "lrc");
  assert.equal(detect(serialize(doc, "elrc")).format, "elrc");
  assert.equal(detect(serialize(doc, "yrc")).format, "yrc");
  assert.equal(detect(serialize(doc, "ass")).format, "ass");
  assert.equal(detect("hello").format, "unknown");
});

test("word formats keep word counts through a round trip", () => {
  for (const f of ["ttml", "elrc", "yrc", "ass"] as const) {
    const r = parseAny(serialize(doc, f));
    assert.equal(r.ok, true, f);
    assert.equal(countWords(r.doc), countWords(doc), f);
    const w0 = r.doc.lines[0].words[0];
    assert.ok(Math.abs(w0.begin - doc.lines[0].words[0].begin) <= 10, f);
  }
});

test("lrc drops words and warns", () => {
  const o = convertText(sampleTtml(), "lrc");
  assert.equal(o.ok, true);
  assert.ok(o.warnings.some((w) => w.startsWith("Lossy")));
});

test("garbage never throws", () => {
  for (const g of ["", "<tt", "[00:xx]", "Dialogue:", "\u0000\u0001", "{}", "[1,2](a,b)"]) {
    const r = parseAny(g);
    assert.equal(typeof r.ok, "boolean");
  }
  assert.equal(readTags(new ArrayBuffer(10)).container, "unknown");
  assert.equal(parseWhisperJson("nope").ok, false);
});

test("validator finds the planted flaws and autofix never moves a word start", () => {
  const bad = buildFlawedDoc();
  const issues = validate(bad);
  assert.ok(issues.some((i) => i.code === "overlap"));
  assert.ok(issues.some((i) => i.code === "zero-duration"));
  assert.ok(issues.some((i) => i.code === "gap"));
  assert.ok(summarize(issues).error + summarize(issues).warn > 0);
  const r = autofix(bad);
  const starts = (d: typeof bad) => d.lines.flatMap((l) => l.words.filter((w) => w.text.trim()).map((w) => w.begin));
  assert.deepEqual(starts(r.doc), starts(bad));
  assert.ok(!validate(r.doc).some((i) => i.code === "overlap"));
});

test("offset shifts every time", () => {
  const o = convertText(sampleTtml(), "yrc", { offsetMs: 500 });
  const r = parseAny(o.text);
  assert.equal(r.doc.lines[0].words[0].begin, doc.lines[0].words[0].begin + 500);
});

test("edit ops keep structure sane", () => {
  const s = splitLine(doc, 0, 3);
  assert.equal(s.lines.length, doc.lines.length + 1);
  assert.equal(joinPrev(s, 1).lines.length, doc.lines.length);
  const w = splitWord(doc, 0, 1);
  const parent = doc.lines[0].words[1];
  assert.ok(w.lines[0].words[1].begin >= parent.begin && w.lines[0].words[2].end <= parent.end);
  const n = nudge(doc, [{ l: 0, w: 0 }], 250, "selection");
  assert.equal(n.lines[0].words[0].begin, doc.lines[0].words[0].begin + 250);
  assert.ok(autoSplit(doc, 4).lines.every((l) => l.words.length <= 5));
});

test("weight spread covers the line window", () => {
  const lineOnly = parseAny(serialize(doc, "lrc")).doc;
  const r = weightSpread(lineOnly, { sensitivity: 0.5, minWordMs: 80, gapMs: 20 });
  assert.equal(r.timing, "word");
  assert.equal(r.lines[0].words.length, doc.lines[0].words.length);
  assert.ok(r.lines[0].words[0].begin === lineOnly.lines[0].begin);
});

test("onsets on a 120 BPM click", () => {
  const sr = 22050;
  const x = new Float32Array(sr * 4);
  for (let b = 0; b < 8; b++) for (let i = 0; i < 400; i++) x[b * 0.5 * sr + i] = Math.sin(i * 0.3) * (1 - i / 400);
  const on = detectOnsets(x, sr, 0.6);
  assert.ok(on.length >= 6 && on.length <= 10, String(on.length));
});

test("whisper json aligns to document words", () => {
  const words = doc.lines[0].words.map((w, i) => ({ text: " " + w.text.toLowerCase(), offsets: { from: 1000 + i * 300, to: 1250 + i * 300 } }));
  const j = JSON.stringify({ transcription: [{ tokens: words }] });
  const p = parseWhisperJson(j);
  assert.equal(p.ok, true);
  const a = alignWhisper({ ...doc, lines: [doc.lines[0]] }, p.words);
  assert.equal(a.matched, a.total);
  assert.equal(a.doc.lines[0].words[0].begin, 1000);
});

test("wsola stretches length and cascades to 4x", () => {
  const sr = 8000;
  const x = new Float32Array(sr);
  for (let i = 0; i < x.length; i++) x[i] = Math.sin((2 * Math.PI * 220 * i) / sr);
  const y = wsola(x, 2);
  assert.ok(Math.abs(y.length - x.length * 2) <= 2);
  const z = slow4x(x);
  assert.ok(Math.abs(z.length - x.length * 4) <= 4);
  assert.ok(z.some((v) => Math.abs(v) > 0.5));
});

test("word window is bounded to 8 seconds", () => {
  const w = wordWindow(10000, 30000, 60000);
  assert.ok(w.to - w.from <= 8000);
  assert.equal(wordWindow(100, 500, 60000).from, 0);
});
