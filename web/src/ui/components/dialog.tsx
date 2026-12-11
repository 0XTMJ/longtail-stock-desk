"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "../lib/cn";

/**
 * Modal built on the native <dialog> element: focus trap, Esc to close and
 * the top layer come from the browser. Controlled by `open`.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  variant = "modal",
  label,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** `sheet-left` slides in from the left edge (mobile navigation drawer). */
  variant?: "modal" | "sheet-left";
  /** Accessible name when there is no visible title. */
  label?: string;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Click on the backdrop (the dialog box itself, outside the inner panel) closes.
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      className={cn(
        "bg-card p-0 text-foreground shadow-lift",
        variant === "modal" &&
          "w-[min(36rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-tile border border-border",
        variant === "sheet-left" && "sheet-left border-r border-border",
        className,
      )}
    >
      {open ? (
        <div className={cn("flex h-full flex-col", variant === "modal" && "p-5")}>
          {title ? (
            <div className="mb-4 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-base font-semibold">
                  {title}
                </h2>
                {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="-mr-1 -mt-1 rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
