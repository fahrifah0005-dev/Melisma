import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../utils/cn";
import { useStore } from "../state/store";
import { IconClose, IconUpload } from "./Icons";

export function Panel({ title, right, children, className, bodyClass }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("panel min-w-0", className)}>
      {(title || right) && (
        <header className="panel-h">
          <span className="min-w-0 max-w-full">{title}</span>
          {right && <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{right}</span>}
        </header>
      )}
      <div className={cn("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border-l border-rule px-4 py-3 first:border-l-0">
      <div className="eyebrow truncate">{label}</div>
      <div className={cn("mono mt-1 text-[22px] leading-none tabular-nums", accent ? "text-accent" : "text-paper")}>{value}</div>
      {hint && <div className="mt-1.5 truncate text-[11px] text-paper-3">{hint}</div>}
    </div>
  );
}

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;

export function PageHead({ no, title, lead, aside }: { no: string; title: string; lead: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
      <div className="min-w-0 max-w-[62ch]">
        <div className="eyebrow mb-2">{no}</div>
        <h1 className="display m-0 text-[34px] font-normal leading-[1.05] tracking-[-0.015em] text-paper sm:text-[42px]">{title}</h1>
        <p className="mb-0 mt-3 text-[14px] leading-relaxed text-paper-2">{lead}</p>
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
    </div>
  );
}

export function Tag({ children, kind }: { children: ReactNode; kind?: "net" | "est" | "syn" | "no" }) {
  return <span className={cn("chip", kind === "net" && "chip-acc")}>{children}</span>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, textarea, input")?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => { window.removeEventListener("keydown", k, true); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-0/80 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn("panel rise flex max-h-[88vh] w-full flex-col shadow-2xl", wide ? "max-w-3xl" : "max-w-xl")}>
        <header className="panel-h">
          <span>{title}</span>
          <button className="btn btn-quiet btn-sm" onClick={onClose} aria-label="Close dialog"><IconClose /></button>
        </header>
        <div className="scroll-y min-h-0 p-4">{children}</div>
      </div>
    </div>
  );
}

export function DownloadModal() {
  const { modal, closeModal, toast } = useStore();
  if (!modal) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(modal.text); toast("Copied to clipboard. Paste it into a file named " + modal.name + "."); }
    catch { toast("Clipboard is blocked here. Select the text and copy it by hand.", "err"); }
  };
  return (
    <Modal title={`Save ${modal.name}`} onClose={closeModal} wide>
      <p className="mt-0 text-paper-2">This frame blocks direct downloads. Copy the text below into a file named <span className="mono text-paper">{modal.name}</span>, or open Melisma in its own tab to download directly.</p>
      <textarea className="field" style={{ minHeight: 280 }} readOnly value={modal.text} onFocus={(e) => e.currentTarget.select()} aria-label="File contents" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={copy}>Copy text</button>
        <button className="btn" onClick={closeModal}>Close</button>
      </div>
    </Modal>
  );
}

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-3 left-3 right-3 z-[60] flex flex-col items-end gap-2 sm:left-auto sm:max-w-md" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={cn("panel rise pointer-events-auto w-full border-l-2 px-4 py-3 text-[13px] shadow-xl", t.kind === "err" ? "border-l-accent" : "border-l-paper-3")}>
          <span className="mono mr-2 text-[11px] text-paper-3">{t.kind === "err" ? "Problem" : "Done"}</span>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function FileButton({ accept, onFile, children, multiple, className, disabled }: { accept: string; onFile: (f: File[]) => void; children: ReactNode; multiple?: boolean; className?: string; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) onFile(f); e.target.value = ""; }} />
      <button className={cn("btn", className)} disabled={disabled} onClick={() => ref.current?.click()}><IconUpload />{children}</button>
    </>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-[6px] w-full bg-ink-3">
      <div className="h-full bg-accent" style={{ width: `${Math.round(value * 100)}%`, transition: "width 200ms ease-out" }} />
    </div>
  );
}

export function Notice({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "warn" }) {
  return <p className={cn("m-0 border-l-2 bg-ink-1 px-3 py-2 text-[12.5px] leading-relaxed text-paper-2", tone === "warn" ? "border-accent" : "border-rule-2")}>{children}</p>;
}
