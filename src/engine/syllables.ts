/** Vowel-group syllable count. A heuristic (estimasi), minimum 1 for any word with letters. */
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z\u00e0-\u00ff]/g, "");
  if (!w) return 0;
  const groups = w.match(/[aeiouy\u00e0-\u00e6\u00e8-\u00ef\u00f2-\u00f6\u00f9-\u00fd]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}
