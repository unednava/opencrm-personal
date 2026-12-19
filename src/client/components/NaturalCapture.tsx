import { useState } from "react";
import {
  CheckCircle2,
  Gift as GiftIcon,
  Heart,
  Loader2,
  MessageCircle,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import type {
  CaptureApplyResult,
  CaptureProposal,
  Circle,
  Contact,
} from "../../shared/types";
import { CIRCLES } from "../../shared/types";
import { api } from "../lib/api";
import { todayISO } from "../lib/format";
import {
  CHANNELS,
  btnPrimary,
  btnSecondary,
  cx,
  giftStatusTheme,
  inputCls,
} from "../lib/ui";
import { Field } from "./primitives";
import { ContactPicker } from "./ContactPicker";

function cloneProposal(
  proposal: CaptureProposal,
  contacts: Contact[]
): CaptureProposal {
  const draft = JSON.parse(JSON.stringify(proposal)) as CaptureProposal;
  if (draft.contact.mode === "existing") {
    const match =
      contacts.find((contact) => contact.id === draft.contact.id) ??
      contacts.find(
        (contact) =>
          contact.name.trim().toLowerCase() ===
          draft.contact.name.trim().toLowerCase()
      );
    if (match) {
      draft.contact.id = match.id;
      draft.contact.name = match.name;
    } else {
      draft.contact.mode = "new";
      draft.contact.id = null;
    }
  }
  if (!draft.interaction.date) draft.interaction.date = todayISO();
  if (!draft.interaction.channel) draft.interaction.channel = "En persona";
  return draft;
}

export function NaturalCapture({
  contacts,
  onSaved,
  onOpenContact,
}: {
  contacts: Contact[];
  onSaved: () => void;
  onOpenContact: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [proposal, setProposal] = useState<CaptureProposal | null>(null);
  const [result, setResult] = useState<CaptureApplyResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function analyze() {
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Escribe una nota para analizar.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setResult(null);
    try {
      const response = await api.parseCapture(trimmed);
      setProposal(cloneProposal(response.proposal, contacts));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo analizar la nota"
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function patchContact(patch: Partial<CaptureProposal["contact"]>) {
    setProposal((previous) =>
      previous
        ? { ...previous, contact: { ...previous.contact, ...patch } }
        : previous
    );
  }

  function patchInteraction(patch: Partial<CaptureProposal["interaction"]>) {
    setProposal((previous) =>
      previous
        ? {
            ...previous,
            interaction: { ...previous.interaction, ...patch },
          }
        : previous
    );
  }

  function chooseContactMode(mode: "existing" | "new") {
    if (mode === "existing" && contacts.length === 0) return;
    setProposal((previous) => {
      if (!previous) return previous;
      if (mode === "new") {
        return {
          ...previous,
          contact: { ...previous.contact, mode: "new", id: null },
        };
      }
      const selected =
        contacts.find((contact) => contact.id === previous.contact.id) ??
        contacts[0];
      return {
        ...previous,
        contact: {
          ...previous.contact,
          mode: "existing",
          id: selected?.id ?? "",
          name: selected?.name ?? previous.contact.name,
        },
      };
    });
  }

  function removePreference(index: number) {
    setProposal((previous) =>
      previous
        ? {
            ...previous,
            preferences: previous.preferences.filter((_, i) => i !== index),
          }
        : previous
    );
  }

  function removeGift(index: number) {
    setProposal((previous) =>
      previous
        ? {
            ...previous,
            gifts: previous.gifts.filter((_, i) => i !== index),
          }
        : previous
    );
  }

  async function confirm() {
    if (!proposal) return;
    setError(null);
    if (proposal.contact.mode === "existing") {
      const found = contacts.find(
        (contact) => contact.id === proposal.contact.id
      );
      if (!found) {
        setError("Elige un contacto existente para guardar la captura.");
        return;
      }
    } else if (!proposal.contact.name.trim()) {
      setError("Escribe el nombre de la persona.");
      return;
    }
    if (
      proposal.interaction.include &&
      !proposal.interaction.summary.trim()
    ) {
      setError("Escribe el resumen de la charla o desmarca «Incluir charla».");
      return;
    }

    setSaving(true);
    try {
      const response = await api.applyCapture(proposal);
      setResult(response.result);
      setProposal(null);
      setText("");
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la captura"
      );
    } finally {
      setSaving(false);
    }
  }

  function cancelPreview() {
    setProposal(null);
    setError(null);
  }

  function resetAll() {
    setText("");
    setProposal(null);
    setResult(null);
    setError(null);
  }

  if (result) {
    return (
      <div className="p-4 sm:p-5">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-400/30 bg-emerald-50/70 dark:bg-emerald-500/10 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Captura guardada
              </h3>
              <p className="mt-0.5 text-xs leading-5 text-emerald-800 dark:text-emerald-200">
                {result.created_contact
                  ? "Se creó la ficha de "
                  : "Se actualizó la ficha de "}
                <strong>{result.contact_name}</strong>.
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/70 dark:bg-[#211F1C]/70 px-2 py-2">
              <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                {result.created_interaction_id ? 1 : 0}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Charla
              </p>
            </div>
            <div className="rounded-xl bg-white/70 dark:bg-[#211F1C]/70 px-2 py-2">
              <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                {result.created_preferences_count}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Gustos
              </p>
            </div>
            <div className="rounded-xl bg-white/70 dark:bg-[#211F1C]/70 px-2 py-2">
              <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                {result.created_gifts_count}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Regalos
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => onOpenContact(result.contact_id)}
              className={cx(btnPrimary, "sm:flex-1")}
            >
              <UserRound className="h-4 w-4" />
              Abrir ficha
            </button>
            <button
              type="button"
              onClick={resetAll}
              className={cx(btnSecondary, "sm:flex-1")}
            >
              Nueva captura
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (proposal) {
    const existingContact = contacts.find(
      (contact) => contact.id === proposal.contact.id
    );
    return (
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
              Propuesta de captura
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Revisa y ajusta los datos antes de guardar.
            </p>
          </div>
          <span
            className={cx(
              "rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset",
              proposal.source === "workers-ai"
                ? "bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-violet-200 dark:ring-violet-400/30"
                : "bg-stone-100 dark:bg-[#2A2723] text-stone-600 dark:text-stone-300 ring-stone-200 dark:ring-white/[0.08]"
            )}
          >
            {proposal.source === "workers-ai"
              ? "Workers AI"
              : "Analizador local"}
          </span>
        </div>

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-3.5">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
              <UserRound className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">Contacto</h3>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 dark:bg-[#2A2723] p-1">
            <button
              type="button"
              onClick={() => chooseContactMode("existing")}
              disabled={contacts.length === 0}
              className={cx(
                "rounded-md px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-40",
                proposal.contact.mode === "existing"
                  ? "bg-white dark:bg-[#211F1C] text-indigo-700 dark:text-indigo-300 shadow-sm"
                  : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-[#F5F2ED]"
              )}
            >
              Existente
            </button>
            <button
              type="button"
              onClick={() => chooseContactMode("new")}
              className={cx(
                "rounded-md px-2 py-1.5 text-[11px] font-semibold transition",
                proposal.contact.mode === "new"
                  ? "bg-white dark:bg-[#211F1C] text-indigo-700 dark:text-indigo-300 shadow-sm"
                  : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-[#F5F2ED]"
              )}
            >
              Nuevo contacto
            </button>
          </div>

          {proposal.contact.mode === "existing" ? (
            <div className="mt-2">
              <ContactPicker
                contacts={contacts}
                value={proposal.contact.id ?? ""}
                onChange={(id) => {
                  const selected = contacts.find(
                    (contact) => contact.id === id
                  );
                  patchContact({
                    id,
                    name: selected?.name ?? proposal.contact.name,
                  });
                }}
                emptyLabel="Elige un contacto"
                ariaLabel="Contacto existente"
              />
              {existingContact && (
                <p className="mt-1 text-[11px] text-stone-400">
                  Se guardará en la ficha de {existingContact.name}.
                </p>
              )}
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <input
                value={proposal.contact.name}
                onChange={(event) =>
                  patchContact({ name: event.target.value })
                }
                className={inputCls}
                placeholder="Nombre de la persona *"
                aria-label="Nombre del contacto nuevo"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={proposal.contact.circle}
                  onChange={(event) =>
                    patchContact({ circle: event.target.value as Circle })
                  }
                  className={inputCls}
                  aria-label="Círculo del contacto nuevo"
                >
                  {CIRCLES.map((circle) => (
                    <option key={circle} value={circle}>
                      {circle}
                    </option>
                  ))}
                </select>
                <input
                  value={proposal.contact.city ?? ""}
                  onChange={(event) =>
                    patchContact({ city: event.target.value || null })
                  }
                  className={inputCls}
                  placeholder="Ciudad"
                  aria-label="Ciudad del contacto nuevo"
                />
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300">
                <MessageCircle className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
                Incluir charla
              </span>
            </span>
            <input
              type="checkbox"
              checked={proposal.interaction.include}
              onChange={(event) =>
                patchInteraction({ include: event.target.checked })
              }
              className="h-4 w-4 rounded border-stone-300 dark:border-white/[0.08] text-indigo-600 dark:text-indigo-300"
            />
          </label>

          {proposal.interaction.include && (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Fecha">
                  <input
                    type="date"
                    value={proposal.interaction.date}
                    onChange={(event) =>
                      patchInteraction({ date: event.target.value })
                    }
                    className={inputCls}
                  />
                </Field>
                <Field label="Canal">
                  <select
                    value={proposal.interaction.channel}
                    onChange={(event) =>
                      patchInteraction({ channel: event.target.value })
                    }
                    className={inputCls}
                  >
                    {CHANNELS.map((channel) => (
                      <option key={channel} value={channel}>
                        {channel}
                      </option>
                    ))}
                    {!CHANNELS.some(
                      (channel) => channel === proposal.interaction.channel
                    ) && (
                      <option value={proposal.interaction.channel}>
                        {proposal.interaction.channel}
                      </option>
                    )}
                  </select>
                </Field>
              </div>
              <Field label="Resumen">
                <textarea
                  value={proposal.interaction.summary}
                  onChange={(event) =>
                    patchInteraction({ summary: event.target.value })
                  }
                  rows={3}
                  className={cx(inputCls, "resize-y")}
                  placeholder="¿De qué hablaron?"
                />
              </Field>
              <Field label="Temas pendientes">
                <input
                  value={proposal.interaction.pending_topics ?? ""}
                  onChange={(event) =>
                    patchInteraction({
                      pending_topics: event.target.value || null,
                    })
                  }
                  className={inputCls}
                  placeholder="Ej. Mandarle la ruta del Ajusco"
                />
              </Field>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-3.5">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <Heart className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
              Gustos detectados
            </h3>
            <span className="ml-auto rounded-full bg-stone-100 dark:bg-[#2A2723] px-2 py-0.5 text-[10px] font-bold text-stone-500 dark:text-stone-400">
              {proposal.preferences.length}
            </span>
          </div>
          {proposal.preferences.length === 0 ? (
            <p className="mt-2 text-[11px] text-stone-400">
              No se detectaron gustos en la nota.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {proposal.preferences.map((preference, index) => (
                <li
                  key={`${preference.category}-${preference.value}-${index}`}
                  className="flex items-start gap-2 rounded-lg bg-amber-50/60 dark:bg-amber-500/10 p-2 ring-1 ring-inset ring-amber-100 dark:ring-amber-400/30"
                >
                  <span className="mt-0.5 shrink-0 rounded bg-white dark:bg-[#211F1C] px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    {preference.category}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-stone-800 dark:text-[#F5F2ED]">
                      {preference.value}
                    </span>
                    {preference.notes && (
                      <span className="block text-[10px] text-stone-500 dark:text-stone-400">
                        {preference.notes}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePreference(index)}
                    aria-label={`Quitar gusto ${preference.value}`}
                    className="rounded p-1 text-stone-400 transition hover:bg-white dark:hover:bg-[#211F1C] hover:text-rose-600 dark:hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-3.5">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-500">
              <GiftIcon className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
              Regalos detectados
            </h3>
            <span className="ml-auto rounded-full bg-stone-100 dark:bg-[#2A2723] px-2 py-0.5 text-[10px] font-bold text-stone-500 dark:text-stone-400">
              {proposal.gifts.length}
            </span>
          </div>
          {proposal.gifts.length === 0 ? (
            <p className="mt-2 text-[11px] text-stone-400">
              No se detectaron regalos en la nota.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {proposal.gifts.map((gift, index) => (
                <li
                  key={`${gift.item}-${index}`}
                  className="flex items-start gap-2 rounded-lg bg-rose-50/50 dark:bg-rose-500/10 p-2 ring-1 ring-inset ring-rose-100 dark:ring-rose-400/30"
                >
                  <GiftIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-stone-800 dark:text-[#F5F2ED]">
                      {gift.item}
                    </span>
                    <span className="block text-[10px] text-stone-500 dark:text-stone-400">
                      {gift.direction === "given" ? "Dado" : "Recibido"}
                      {gift.occasion ? ` · ${gift.occasion}` : ""} ·{" "}
                      {giftStatusTheme[gift.status].label}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeGift(index)}
                    aria-label={`Quitar regalo ${gift.item}`}
                    className="rounded p-1 text-stone-400 transition hover:bg-white dark:hover:bg-[#211F1C] hover:text-rose-600 dark:hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && (
          <p className="rounded-xl bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse">
          <button
            type="button"
            onClick={confirm}
            disabled={saving}
            className={cx(btnPrimary, "sm:flex-1")}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {saving ? "Guardando…" : "Confirmar y guardar"}
          </button>
          <button
            type="button"
            onClick={cancelPreview}
            disabled={saving}
            className={cx(btnSecondary, "sm:flex-1")}
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-4 sm:p-5">
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Nota libre
          </span>
          <span className="text-[10px] text-stone-400">
            {text.length}/2000
          </span>
        </div>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          maxLength={2000}
          className={cx(inputCls, "resize-y")}
          placeholder="Hoy tomé café con Sofía, le encanta el matcha, pendiente mandarle la ruta del Ajusco…"
          aria-label="Nota libre para captura con IA"
        />
        <p className="mt-1.5 text-[11px] leading-4 text-stone-400">
          Detectamos contacto, charla, gustos y regalos. Revisas y ajustas todo
          antes de guardar. Si Workers AI no está disponible, usamos el
          analizador local.
        </p>
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={analyze}
        disabled={analyzing}
        className={cx(btnPrimary, "w-full")}
      >
        {analyzing ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4" />
        )}
        {analyzing ? "Analizando…" : "Analizar"}
      </button>
    </div>
  );
}
