import { type Doc, reindex } from "./types";
import { buildDoc } from "./seg";
import { writeTtml } from "./ttml";
import { countSyllables } from "./syllables";

/** Original text written for this build. Timings are authored, not derived from audio. */
const LYRICS = [
  "The lamp is low and the room is still",
  "Every word waits for its hour",
  "Hold the vowel, let it lean",
  "Across the long and quiet air",
  "Nothing here is hurried",
  "Nothing here is lost",
  "Say it slowly, say it true",
  "Let the last sound find the door",
  "Morning will not ask us why",
  "We kept the time by hand",
  "Syllable by syllable",
  "Until the page was warm",
  "Sing it once and sing it plain",
  "Leave the rest to the silence",
  "The lamp is low and the room is still",
  "And the word stays where it fell",
];

const HOLD: Record<string, number> = {
  still: 1500, hour: 1300, lean: 1500, air: 1900, lost: 1500, true: 1400, door: 1400,
  why: 1300, hand: 1200, warm: 1900, plain: 1300, silence: 1500, fell: 2100,
};

export function buildSampleDoc(): Doc {
  let cursor = 3200;
  const lines = LYRICS.map((text, i) => {
    const begin = cursor;
    const words = text.split(" ").map((raw) => {
      const clean = raw.replace(/[^A-Za-z']/g, "");
      const dur = HOLD[clean.toLowerCase()] ?? 150 + 165 * countSyllables(clean);
      const w = { id: "", text: raw, begin: cursor, end: cursor + dur, sp: true };
      cursor += dur + (/[,.]$/.test(raw) ? 260 : 40);
      return w;
    });
    cursor += i === 3 || i === 7 || i === 11 ? 1800 : 700;
    return { begin, end: words[words.length - 1].end, text, words };
  });
  return buildDoc(lines, { title: "Night office (bundled sample)", artist: "Melisma sample text" });
}

export const SAMPLE_NAME = "night_office_sample.ttml";
export const sampleTtml = (): string => writeTtml(buildSampleDoc());

/** Deliberately damaged copy for the validator example. */
export function buildFlawedDoc(): Doc {
  const d = buildSampleDoc();
  const lines = d.lines.map((l) => ({ ...l, words: l.words.map((w) => ({ ...w })) }));
  if (lines[2]?.words[2]) lines[2].words[2].begin = lines[2].words[1].end - 140;
  if (lines[4]?.words[1]) lines[4].words[1].end = lines[4].words[1].begin;
  if (lines[8]?.words[3]) {
    const shift = 3600;
    for (let j = 3; j < lines[8].words.length; j++) { lines[8].words[j].begin += shift; lines[8].words[j].end += shift; }
    lines[8].end += shift;
  }
  if (lines[6]) lines[6].words.splice(3, 0, { id: "", text: " ", begin: lines[6].words[2].end, end: lines[6].words[2].end + 20, sp: true });
  return reindex({ ...d, lines }, true);
}
export const flawedTtml = (): string => writeTtml(buildFlawedDoc());
