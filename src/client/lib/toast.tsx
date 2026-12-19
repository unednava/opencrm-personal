import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cx } from "./ui";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const TOAST_DURATION_MS = 3500;
const ToastContext = createContext<ToastApi | null>(null);

const kindStyles: Record<ToastKind, string> = {
  success: "text-emerald-500 dark:text-emerald-400",
  error: "text-rose-500 dark:text-rose-400",
  info: "text-indigo-500 dark:text-indigo-400",
};

const kindIcons = { success: CheckCircle2, error: XCircle, info: Info } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const pendingDismissIds = useRef(new Set<number>());
  const regionRef = useRef<HTMLDivElement>(null);
  const lastPromotedToastId = useRef(0);

  const dismiss = useCallback((id: number, moveFocus = false) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    pendingDismissIds.current.delete(id);

    if (moveFocus && regionRef.current) {
      const buttons = Array.from(
        regionRef.current.querySelectorAll<HTMLButtonElement>(
          "button[data-toast-close]"
        )
      );
      const currentIdx = buttons.findIndex(
        (btn) => Number(btn.dataset.toastClose) === id
      );
      const nextBtn =
        buttons[currentIdx + 1] ?? buttons[currentIdx - 1] ?? null;
      if (nextBtn) {
        requestAnimationFrame(() => nextBtn.focus());
      }
    }

    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: number) => {
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing);
      timers.current.set(
        id,
        setTimeout(() => {
          if (
            regionRef.current &&
            document.activeElement &&
            regionRef.current.contains(document.activeElement)
          ) {
            pendingDismissIds.current.add(id);
            return;
          }
          dismiss(id);
        }, TOAST_DURATION_MS)
      );
    },
    [dismiss]
  );

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-3), { id, kind, message }]);
      setAnnouncement(message);
      scheduleDismiss(id);
    },
    [scheduleDismiss]
  );

  useLayoutEffect(() => {
    const el = regionRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    const latestId = toasts[toasts.length - 1]?.id ?? 0;

    try {
      if (toasts.length === 0) {
        if (el.matches(":popover-open")) el.hidePopover();
        lastPromotedToastId.current = 0;
      } else if (
        !el.matches(":popover-open") ||
        latestId > lastPromotedToastId.current
      ) {
        // Re-promover al tope de Top Layer para quedar encima de cualquier <dialog> abierto.
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
        lastPromotedToastId.current = latestId;
      }
    } catch {
      // Fallback silencioso en entornos sin soporte completo de Top Layer
    }
  }, [toasts]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => push("success", message),
      error: (message) => push("error", message),
      info: (message) => push("info", message),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <p className="sr-only">Avisos de la aplicación</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div
        ref={regionRef}
        popover="manual"
        role="region"
        aria-label="Notificaciones"
        onBlur={(event) => {
          if (
            regionRef.current &&
            !regionRef.current.contains(event.relatedTarget as Node | null) &&
            pendingDismissIds.current.size > 0
          ) {
            const ids = Array.from(pendingDismissIds.current);
            pendingDismissIds.current.clear();
            ids.forEach((id) => scheduleDismiss(id));
          }
        }}
        className="crm-toast-region"
      >
        {toasts.map((toast) => {
          const Icon = kindIcons[toast.kind];
          return (
            <div
              key={toast.id}
              role={toast.kind === "error" ? "alert" : "status"}
              className="animate-slide-up pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border border-stone-200/80 bg-white/95 px-4 py-3 text-sm text-stone-800 shadow-xl shadow-stone-900/10 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#2A2723]/95 dark:text-[#F5F2ED] dark:shadow-black/40"
            >
              <Icon
                className={cx("h-5 w-5 shrink-0", kindStyles[toast.kind])}
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 break-words font-medium">
                {toast.message}
              </p>
              <button
                type="button"
                data-toast-close={toast.id}
                onClick={() => dismiss(toast.id, true)}
                aria-label="Cerrar notificación"
                className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-[#34302B] dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast debe usarse dentro de ToastProvider");
  return ctx;
}
