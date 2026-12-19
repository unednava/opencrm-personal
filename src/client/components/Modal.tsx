import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { btnDanger, btnSecondary, cx } from "../lib/ui";

const modalSizes = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-3xl",
} as const;

function isOutsideDialog(
  dialog: HTMLDialogElement,
  clientX: number,
  clientY: number
): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "md",
  onSubmit,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof modalSizes;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  /** El contenido se monta después de `showModal()` para que `autoFocus`
   * funcione dentro del diálogo ya abierto (como en el resto de modales). */
  const [contentReady, setContentReady] = useState(false);
  const pointerDownOutside = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    setContentReady(true);
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const body = (
    <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-5 py-4">
      {children}
    </div>
  );
  const footerNode = footer ? (
    <div className="border-t border-stone-100 bg-stone-50/70 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 dark:border-white/[0.08] dark:bg-[#211F1C]/70">
      {footer}
    </div>
  ) : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        pointerDownOutside.current = dialog
          ? isOutsideDialog(dialog, event.clientX, event.clientY)
          : false;
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        const startedOutside = pointerDownOutside.current;
        pointerDownOutside.current = false;
        if (
          dialog &&
          startedOutside &&
          isOutsideDialog(dialog, event.clientX, event.clientY)
        ) {
          onClose();
        }
      }}
      onPointerCancel={() => {
        pointerDownOutside.current = false;
      }}
      className={cx(
        "open:flex animate-sheet-up sm:animate-slide-up max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-stone-900 shadow-2xl dark:bg-[#211F1C] dark:text-[#F5F2ED] dark:ring-1 dark:ring-white/[0.08] sm:rounded-3xl",
        !footer && "pb-[env(safe-area-inset-bottom)] sm:pb-0",
        modalSizes[size]
      )}
    >
      {contentReady && (
        <>
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-stone-300 dark:bg-[#34302B] sm:hidden" />
          <div className="flex items-start justify-between gap-4 border-b border-stone-100 px-5 py-4 dark:border-white/[0.08]">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-lg font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-[#2A2723] dark:hover:text-stone-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {onSubmit ? (
            <form
              onSubmit={onSubmit}
              className="flex min-h-0 min-w-0 flex-1 flex-col"
              noValidate
            >
              {body}
              {footerNode}
            </form>
          ) : (
            <>
              {body}
              {footerNode}
            </>
          )}
        </>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Eliminar",
  onClose,
  onConfirm,
}: {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Modal
      title={title}
      onClose={() => {
        if (!working) onClose();
      }}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={working}
            autoFocus
            className={btnSecondary}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={working}
            onClick={async () => {
              setWorking(true);
              setError(null);
              try {
                await onConfirm();
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "No se pudo completar"
                );
              } finally {
                setWorking(false);
              }
            }}
            className={btnDanger}
          >
            {working ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            {confirmLabel}
          </button>
        </div>
      }
    >
      <div className="flex gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="space-y-1 text-sm text-stone-600 dark:text-stone-300">
          <div>{description}</div>
          <p className="text-xs text-stone-400 dark:text-stone-500">
            Esta acción no se puede deshacer.
          </p>
        </div>
      </div>
      {error && (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
          {error}
        </p>
      )}
    </Modal>
  );
}
