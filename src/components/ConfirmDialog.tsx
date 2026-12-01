"use client";
import { useEffect, useId, useRef } from "react";

/** Native modal <dialog>: built-in focus containment, Escape and focus return. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-b`}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="panel m-auto w-[min(92vw,420px)] p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={`${id}-t`} className="text-lg font-bold">
        {title}
      </h2>
      <p id={`${id}-b`} className="mt-2 text-ink-soft">
        {body}
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel} autoFocus>
          Keep playing
        </button>
        <button type="button" className="btn-primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
