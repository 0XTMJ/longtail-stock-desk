"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "../lib/cn";

/**
 * Toasts (written for this repo, S21). One live region, newest last; a toast
 * with the same `id` is updated in place, so a receipt's toast follows its
 * lifecycle (sent → confirmed → reconciled) instead of stacking.
 */
export type ToastTone = "neutral" | "positive" | "negative" | "accent";

export interface Toast {
  id: string;
  title: React.ReactNode;
  body?: React.ReactNode;
  tone?: ToastTone;
  /** Auto-dismiss after this many ms; 0 keeps it until closed. */
  ttl?: number;
}

interface ToastApi {
  show: (t: Toast) => void;
  dismiss: (id: string) => void;
}

const Ctx = React.createContext<ToastApi | null>(null);

const TONE: Record<ToastTone, string> = {
  neutral: "border-border",
  positive: "border-green",
  negative: "border-red",
  accent: "border-accent/50",
};

const BAR: Record<ToastTone, string> = {
  neutral: "bg-border",
  positive: "bg-green",
  negative: "bg-red",
  accent: "bg-accent",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = React.useCallback((id: string) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
    const tm = timers.current.get(id);
    if (tm) clearTimeout(tm);
    timers.current.delete(id);
  }, []);

  const show = React.useCallback(
    (t: Toast) => {
      setToasts((ts) => {
        const i = ts.findIndex((x) => x.id === t.id);
        if (i < 0) return [...ts.slice(-3), t];
        const next = ts.slice();
        next[i] = t;
        return next;
      });
      const old = timers.current.get(t.id);
      if (old) clearTimeout(old);
      const ttl = t.ttl ?? 8000;
      if (ttl > 0) timers.current.set(t.id, setTimeout(() => dismiss(t.id), ttl));
    },
    [dismiss],
  );

  React.useEffect(() => {
    const m = timers.current;
    return () => m.forEach((t) => clearTimeout(t));
  }, []);

  const api = React.useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:w-96"
      >
        <ol className="w-full space-y-2" aria-live="polite">
          {toasts.map((t) => (
            <li
              key={t.id}
              data-testid="toast"
              className={cn("pointer-events-auto relative flex gap-3 overflow-hidden rounded-tile border bg-card p-3 pl-4 text-sm shadow-lift", TONE[t.tone ?? "neutral"])}
            >
              <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", BAR[t.tone ?? "neutral"])} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{t.title}</div>
                {t.body ? <div className="mt-0.5 text-xs text-muted-foreground">{t.body}</div> : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="-mr-1 -mt-1 self-start rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useToast needs <ToastProvider>");
  return v;
}
