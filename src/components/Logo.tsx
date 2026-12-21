import { VERSION } from "../version";

/**
 * Melisma mark. Construction on a 32 grid: one continuous stroke (stem, valley, rise) draws the letter M.
 * The right stem is not ink: it is the playhead, taller than the letter and in the single accent hue.
 */
export function Mark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Melisma mark" className={className}>
      <path d="M6 27V7L16 20L26 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="miter" />
      <rect x="24" y="4" width="4" height="24" fill="var(--color-accent)" />
    </svg>
  );
}

export function Lockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 text-paper">
      <Mark size={compact ? 28 : 34} />
      <div className="flex flex-col leading-none">
        <span className="display text-[22px] font-medium tracking-[-0.01em]">Melisma</span>
        {!compact && <span className="mono mt-1 text-[10.5px] tracking-[0.12em] text-paper-3">studio {VERSION}</span>}
      </div>
    </div>
  );
}
