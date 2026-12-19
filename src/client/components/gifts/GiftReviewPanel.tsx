import { useEffect, useState } from "react";
import { LoaderCircle, Pencil, Star } from "lucide-react";
import type { Gift } from "../../../shared/types";
import { btnPrimary, btnSecondary, cx, inputCls } from "../../lib/ui";

function StarRating({
  value,
  onRate,
  busy,
  label = "Calificar su reacción de 1 a 5 estrellas",
}: {
  value: number | null;
  onRate: (rating: number) => void;
  busy: boolean;
  /** Texto accesible del grupo de estrellas; cambia si la reseña es propia. */
  label?: string;
}) {
  const current = value ?? 0;
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((rating) => {
        const filled = current >= rating;
        return (
          <button
            key={rating}
            type="button"
            disabled={busy}
            onClick={() => onRate(rating)}
            aria-label={`${rating} de 5 estrellas`}
            aria-pressed={filled}
            className="rounded-md p-0.5 transition hover:scale-110 active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 disabled:opacity-50"
          >
            <Star
              className={cx(
                "h-[15px] w-[15px]",
                filled
                  ? "fill-amber-400 text-amber-400"
                  : "text-stone-300 dark:text-stone-600"
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

function ReactionNote({
  gift,
  onSave,
  emptyLabel = "¿Cómo reaccionó? Escribe una frase…",
  placeholder = "Ej. ¡Le encantó! La usa todos los fines de semana",
  fieldLabel = "Nota de su reacción",
  editLabel = "la nota de su reacción",
}: {
  gift: Gift;
  onSave: (value: string) => Promise<boolean>;
  /** Texto mostrado cuando todavía no hay nota. */
  emptyLabel?: string;
  /** Placeholder del área de texto al editar. */
  placeholder?: string;
  /** Nombre accesible del campo de nota. */
  fieldLabel?: string;
  /** Complemento para las etiquetas de los botones («Editar …»). */
  editLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(gift.reaction_note ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(gift.reaction_note ?? "");
  }, [gift.reaction_note]);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={
          gift.reaction_note
            ? `Editar ${editLabel}`
            : `Añadir ${editLabel}`
        }
        className="flex w-full items-start gap-1.5 rounded-xl border border-dashed border-stone-200 px-2.5 py-2 text-left text-[11.5px] leading-snug text-stone-600 transition hover:border-amber-300 hover:bg-amber-50/40 motion-reduce:transition-none dark:border-white/[0.1] dark:text-stone-300 dark:hover:border-amber-400/40 dark:hover:bg-amber-500/10"
      >
        <Pencil
          className="mt-0.5 h-3 w-3 shrink-0 text-stone-400 dark:text-stone-500"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          {gift.reaction_note ? (
            gift.reaction_note
          ) : (
            <span className="text-stone-400 dark:text-stone-500">
              {emptyLabel}
            </span>
          )}
        </span>
      </button>
    );
  }

  async function commit() {
    setSaving(true);
    const ok = await onSave(draft.trim());
    setSaving(false);
    if (ok) setEditing(false);
  }

  return (
    <div className="space-y-1.5">
      <textarea
        value={draft}
        autoFocus
        rows={2}
        maxLength={280}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setDraft(gift.reaction_note ?? "");
            setEditing(false);
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void commit();
          }
        }}
        aria-label={fieldLabel}
        placeholder={placeholder}
        className={cx(inputCls, "min-h-[64px] resize-y text-base sm:text-[12px]")}
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => {
            setDraft(gift.reaction_note ?? "");
            setEditing(false);
          }}
          className={cx(btnSecondary, "px-2.5 py-1 text-[11.5px]")}
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void commit()}
          className={cx(btnPrimary, "px-2.5 py-1 text-[11.5px]")}
        >
          {saving && <LoaderCircle className="h-3 w-3 animate-spin" />}
          Guardar
        </button>
      </div>
    </div>
  );
}

export function GiftReviewPanel({
  gift,
  onRate,
  busy,
  ratingLabel,
  onSave,
  emptyLabel,
  placeholder,
  fieldLabel,
  editLabel,
  tone = "neutral",
  title,
}: {
  gift: Gift;
  onRate: (rating: number) => void;
  busy: boolean;
  ratingLabel?: string;
  onSave: (value: string) => Promise<boolean>;
  emptyLabel?: string;
  placeholder?: string;
  fieldLabel?: string;
  editLabel?: string;
  tone?: "neutral" | "received";
  title: string;
}) {
  const received = tone === "received";
  return (
    <div
      className={cx(
        "mt-2 rounded-xl",
        received
          ? "bg-white/70 px-2.5 py-2 ring-1 ring-inset ring-rose-100/80 dark:bg-white/[0.04] dark:ring-white/[0.06]"
          : "bg-stone-50/80 p-2.5 dark:bg-white/[0.03]"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cx(
            "text-[9.5px] font-bold uppercase tracking-[0.1em]",
            received
              ? "text-rose-600/90 dark:text-rose-300/90"
              : "text-stone-400 dark:text-stone-500"
          )}
        >
          {title}
        </span>
        <StarRating
          value={gift.reaction_rating ?? null}
          onRate={onRate}
          busy={busy}
          label={ratingLabel}
        />
      </div>
      <div className="mt-1.5">
        <ReactionNote
          gift={gift}
          onSave={onSave}
          emptyLabel={emptyLabel}
          placeholder={placeholder}
          fieldLabel={fieldLabel}
          editLabel={editLabel}
        />
      </div>
    </div>
  );
}
