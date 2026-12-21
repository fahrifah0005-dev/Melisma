import type { CSSProperties } from "react";
import type { Word } from "../engine/types";

export interface RevealStyle {
  id: string;
  label: string;
  mechanism: string;
  font: string;
  fallback: string;
  letters: boolean;
}

export const STYLES: RevealStyle[] = [
  { id: "apple", label: "Apple", mechanism: "Soft-edged wipe of fill travels across the word.", font: "Newsreader", fallback: "Georgia", letters: false },
  { id: "perhuruf", label: "Per Huruf", mechanism: "Each letter lights on its own share of the word duration.", font: "Newsreader italic", fallback: "Georgia italic", letters: true },
  { id: "stabilo", label: "Stabilo", mechanism: "A highlighter band grows under the word.", font: "Permanent Marker", fallback: "Marker Felt or cursive", letters: false },
  { id: "ketik", label: "Ketik", mechanism: "Letters are typed in; a block caret rides the edge.", font: "Special Elite", fallback: "Courier New", letters: true },
  { id: "pop", label: "Pop", mechanism: "Spring scale on entry, then settle.", font: "Instrument Sans", fallback: "system sans", letters: false },
  { id: "panggung", label: "Panggung", mechanism: "Spotlight glow and a footlight rule on the active word.", font: "Bungee", fallback: "Impact", letters: false },
  { id: "gerimis", label: "Gerimis", mechanism: "Letters fall into place from above.", font: "Newsreader", fallback: "Georgia", letters: true },
  { id: "led", label: "LED", mechanism: "Dot-matrix face, lit state with a grid mask.", font: "VT323", fallback: "Courier New", letters: false },
  { id: "api", label: "Api", mechanism: "Flickering heat halo; sung words keep an ember.", font: "Newsreader italic", fallback: "Georgia italic", letters: false },
  { id: "coret", label: "Coret", mechanism: "A marker strike moves through the word; sung words stay struck.", font: "Permanent Marker", fallback: "Marker Felt or cursive", letters: false },
  { id: "glitch", label: "Glitch", mechanism: "Channel split and slip while the word is active.", font: "IBM Plex Mono", fallback: "system mono", letters: false },
  { id: "stempel", label: "Stempel", mechanism: "A frame stamps down around the word.", font: "Special Elite", fallback: "Courier New", letters: false },
  { id: "cetak", label: "Cetak", mechanism: "Letterpress: ink density rises with progress.", font: "Newsreader", fallback: "Georgia", letters: false },
  { id: "iris", label: "Iris", mechanism: "A circular aperture opens over the word.", font: "Instrument Sans", fallback: "system sans", letters: false },
  { id: "kilau", label: "Kilau", mechanism: "A bright band sweeps across the word.", font: "Newsreader", fallback: "Georgia", letters: false },
  { id: "kartu", label: "Kartu", mechanism: "Each word is a card that fills from below.", font: "Instrument Sans", fallback: "system sans", letters: false },
  { id: "galaksi", label: "Galaksi", mechanism: "Letters drift in from scatter and settle.", font: "Newsreader italic", fallback: "Georgia italic", letters: true },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutBack = (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export type WState = "past" | "active" | "future";

export function progressOf(w: Word, t: number): { p: number; state: WState } {
  if (t >= w.end && !(w.end === w.begin && t < w.begin)) return { p: 1, state: "past" };
  if (t < w.begin) return { p: 0, state: "future" };
  return { p: clamp01((t - w.begin) / Math.max(1, w.end - w.begin)), state: "active" };
}

export function StageWord({ w, t, style, selected, onClick }: { w: Word; t: number; style: RevealStyle; selected: boolean; onClick: (e: React.MouseEvent) => void }) {
  const { p, state } = progressOf(w, t);
  const k = state === "past" ? 1 : state === "future" ? 0 : easeOutBack(clamp01(p * 6));
  const step = Math.floor(p * 30);
  const vars: Record<string, string | number> = {
    "--p": p.toFixed(4),
    "--k": k.toFixed(4),
    "--j": state === "active" ? (hash(step + w.begin) * 2 - 1).toFixed(3) : 0,
    "--f": state === "active" ? (0.86 + hash(step * 3 + w.begin) * 0.3).toFixed(3) : 1,
  };
  const chars = Array.from(w.text);
  return (
    <span className={`rw rs-${style.id}${selected ? " sel" : ""}`} data-s={state} data-t={w.text} style={vars as CSSProperties} onClick={onClick} role="button" tabIndex={-1} aria-label={`${w.text}, ${w.begin} ms`}>
      {style.letters
        ? chars.map((c, i) => {
            const lp = clamp01(p * chars.length - i);
            const lv: Record<string, string | number> = { "--lp": lp.toFixed(3), "--rx": (hash(i + w.begin) * 2 - 1).toFixed(2), "--ry": (hash(i * 5 + w.begin + 9) * 2 - 1).toFixed(2) };
            return <span key={i} className="rl" style={lv as CSSProperties}>{c}</span>;
          })
        : w.text}
    </span>
  );
}
