import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  Flag,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type {
  Contact,
  ContactDetail,
  Interaction,
  InteractionSpeaker,
} from "../../shared/types";
import { api } from "../lib/api";
import { todayISO } from "../lib/format";
import { CHANNELS, btnPrimary, btnSecondary, cardCls, cx, inputCls, labelCls } from "../lib/ui";
import { Avatar, EmptyState } from "../components/primitives";
import { Modal } from "../components/Modal";
import { useToast } from "../lib/toast";

/* ---------- Utilidades de fecha y hora ---------- */

const MONTHS_SHORT_ES = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
];

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** SQLite guarda `YYYY-MM-DD HH:MM:SS` en UTC; lo interpretamos como UTC. */
function parseTimestamp(value: string): Date | null {
  if (!value) return null;
  const normalized = value.trim().replace(" ", "T");
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized)
    ? normalized
    : `${normalized}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** `HOY`, `AYER`, `12 DIC` o `12 DIC 2025`. */
function dayLabel(isoDate: string): string {
  const today = new Date();
  if (isoDate === localDayKey(today)) return "HOY";
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isoDate === localDayKey(yesterday)) return "AYER";

  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  const label = `${day} ${MONTHS_SHORT_ES[month - 1] ?? ""}`.trim();
  return year === today.getFullYear() ? label : `${label} ${year}`;
}

/**
 * La hora sólo tiene sentido si la nota se escribió el mismo día de la charla
 * (evita horas falsas al anotar conversaciones retroactivas).
 */
function timeLabel(interaction: Interaction): string | null {
  const created = parseTimestamp(interaction.created_at);
  if (!created) return null;
  if (localDayKey(created) !== interaction.date) return null;
  const hours = String(created.getHours()).padStart(2, "0");
  const minutes = String(created.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function isMine(interaction: Interaction, contact: ContactDetail): boolean {
  if (contact.is_me) return true;
  return (interaction.speaker ?? "me") === "me";
}

/* ---------- Vista principal ---------- */

export function ContactInteractionsView({
  contact,
  me = null,
  onRefresh,
  focusToken = 0,
}: {
  contact: ContactDetail;
  me?: Contact | null;
  onRefresh: () => void;
  focusToken?: number;
}) {
  const toast = useToast();
  const name = firstName(contact.name);
  const isOwner = Boolean(contact.is_me);

  const [speaker, setSpeaker] = useState<InteractionSpeaker>("me");
  const [summary, setSummary] = useState("");
  const [channel, setChannel] = useState<string>("En persona");
  const [date, setDate] = useState(todayISO());
  const [pendingOpen, setPendingOpen] = useState(false);
  const [pendingTopics, setPendingTopics] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Interaction | null>(null);
  /** Cambios de pendiente aplicados de forma optimista. */
  const [doneOverride, setDoneOverride] = useState<Record<string, boolean>>({});
  const [pendingBusy, setPendingBusy] = useState<string | null>(null);
  const [sentToTasks, setSentToTasks] = useState<Record<string, true>>({});
  const [taskBusy, setTaskBusy] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastCountRef = useRef(0);

  const notes = useMemo(
    () =>
      [...contact.interactions].sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.created_at.localeCompare(b.created_at)
      ),
    [contact.interactions]
  );

  const groups = useMemo(() => {
    const result: { day: string; items: Interaction[] }[] = [];
    for (const note of notes) {
      const last = result[result.length - 1];
      if (last && last.day === note.date) last.items.push(note);
      else result.push({ day: note.date, items: [note] });
    }
    return result;
  }, [notes]);

  const count = notes.length;

  function scrollToBottom(behavior: ScrollBehavior = "auto") {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior });
  }

  // Auto-scroll al abrir y al añadir una nota.
  useEffect(() => {
    const grew = notes.length > lastCountRef.current;
    lastCountRef.current = notes.length;
    if (!grew) return;
    const frame = requestAnimationFrame(() => scrollToBottom("smooth"));
    return () => cancelAnimationFrame(frame);
  }, [notes.length]);

  // «Nueva charla» de la cabecera: baja y enfoca la barra de escritura.
  useEffect(() => {
    if (!focusToken) return;
    const node = textareaRef.current;
    if (!node) return;
    // Esperamos un frame: al montar la pestaña el lienzo aún no tiene altura.
    const frame = requestAnimationFrame(() => {
      node.scrollIntoView({ block: "center", behavior: "smooth" });
      node.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusToken]);

  // El textarea crece con el texto sin mostrar barra interna.
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 132)}px`;
  }, [summary]);

  const showPendingInput = pendingOpen || pendingTopics.trim().length > 0;

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const text = summary.trim();
    if (!text || saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.addInteraction(contact.id, {
        date,
        channel,
        summary: text,
        pending_topics: pendingTopics.trim() || null,
        speaker: isOwner ? "me" : speaker,
        pending_done: false,
      });
      setSummary("");
      setPendingTopics("");
      setPendingOpen(false);
      setDate(todayISO());
      toast.success("Charla registrada");
      onRefresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo registrar la charla";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  async function removeNote(interaction: Interaction) {
    setError(null);
    try {
      await api.deleteInteraction(interaction.id);
      toast.success("Charla eliminada");
      onRefresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo eliminar la charla";
      setError(message);
      toast.error(message);
    }
  }

  async function togglePending(interaction: Interaction) {
    const current =
      doneOverride[interaction.id] ?? Boolean(interaction.pending_done);
    const next = !current;
    setPendingBusy(interaction.id);
    setDoneOverride((prev) => ({ ...prev, [interaction.id]: next }));
    try {
      await api.updateInteraction(interaction.id, { pending_done: next });
      toast.success(next ? "Pendiente hecho" : "Pendiente reabierto");
      onRefresh();
    } catch (err) {
      setDoneOverride((prev) => ({ ...prev, [interaction.id]: current }));
      toast.error(
        err instanceof Error ? err.message : "No se pudo actualizar el pendiente"
      );
    } finally {
      setPendingBusy(null);
    }
  }

  async function sendToTasks(interaction: Interaction) {
    const title = interaction.pending_topics?.trim();
    if (!title || sentToTasks[interaction.id] || taskBusy) return;
    setTaskBusy(interaction.id);
    try {
      await api.createTask({
        title,
        status: "todo",
        priority: "media",
        contact_id: contact.id,
      });
      setSentToTasks((prev) => ({ ...prev, [interaction.id]: true }));
      toast.success("Enviado al tablero Tareas");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo crear la tarea"
      );
    } finally {
      setTaskBusy(null);
    }
  }

  return (
    <section className={cx(cardCls, "overflow-hidden")}>
      {/* A. Cabecera del diario */}
      <header className="flex items-center gap-3 border-b border-stone-200/70 px-4 py-3 sm:px-5 dark:border-white/[0.06]">
        <div className="flex shrink-0 items-center -space-x-1.5">
          <Avatar
            name={me?.name ?? "Tú"}
            avatar={me?.avatar ?? null}
            circle={me?.circle ?? contact.circle}
            size="sm"
            className="ring-2 ring-white dark:ring-[#211F1C]"
          />
          {!isOwner && (
            <Avatar
              name={contact.name}
              avatar={contact.avatar}
              circle={contact.circle}
              size="sm"
              className="ring-2 ring-white dark:ring-[#211F1C]"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[13.5px] font-bold tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED]">
            {isOwner
              ? "Diario personal · Tus notas"
              : `Diario de charlas · Tú ↔ ${name}`}
          </h2>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
            {isOwner
              ? "Anota ideas, recordatorios y pendientes propios"
              : `Derecha: tus notas y resúmenes · Izquierda: lo que te contó ${name}`}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10.5px] font-bold text-stone-500 dark:bg-white/[0.07] dark:text-stone-400">
          {count} {count === 1 ? "nota" : "notas"}
        </span>
      </header>

      {error && (
        <p className="mx-3 mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700 sm:mx-4 dark:bg-rose-500/15 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* B. Lienzo del chat */}
      <div className="relative isolate">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-100 dark:opacity-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(120,113,108,0.16) 1px, transparent 0)",
            backgroundSize: "22px 22px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 dark:opacity-100"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(214,211,209,0.10) 1px, transparent 0)",
            backgroundSize: "22px 22px",
          }}
        />
        <div
          ref={scrollRef}
          className="relative max-h-[60dvh] min-h-[280px] overflow-y-auto px-3 py-4 sm:max-h-[540px] sm:px-5"
        >
          {count === 0 ? (
            <div className="flex h-full min-h-[248px] items-center justify-center">
              <EmptyState
                icon={MessageCircle}
                title="Diario vacío"
                description={
                  isOwner
                    ? "Escribe abajo tu primera nota y aparecerá aquí como en un chat."
                    : `Escribe abajo lo que hablaron con ${name} y quedará guardado como en un chat.`
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => (
                <div key={group.day} className="space-y-2.5">
                  <div className="flex justify-center py-0.5">
                    <span className="rounded-full bg-stone-200/70 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-stone-500 dark:bg-white/[0.08] dark:text-stone-400">
                      {dayLabel(group.day)}
                    </span>
                  </div>
                  {group.items.map((interaction) => (
                    <NoteBubble
                      key={interaction.id}
                      interaction={interaction}
                      contact={contact}
                      me={me}
                      mine={isMine(interaction, contact)}
                      done={
                        doneOverride[interaction.id] ??
                        Boolean(interaction.pending_done)
                      }
                      pendingBusy={pendingBusy === interaction.id}
                      taskSent={Boolean(sentToTasks[interaction.id])}
                      taskBusy={taskBusy === interaction.id}
                      onTogglePending={() => void togglePending(interaction)}
                      onSendToTasks={() => void sendToTasks(interaction)}
                      onEdit={() => setEditing(interaction)}
                      onDelete={() => removeNote(interaction)}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* C. Barra de escritura estilo mensajería */}
      <div className="border-t border-stone-200/70 bg-stone-50/60 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4 dark:border-white/[0.06] dark:bg-[#1D1B18]/60">
        <form onSubmit={submit} className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isOwner && (
              <div
                role="group"
                aria-label="¿Quién habla?"
                className="flex min-w-0 items-center gap-0.5 rounded-full bg-stone-200/60 p-0.5 dark:bg-white/[0.07]"
              >
                <button
                  type="button"
                  aria-pressed={speaker === "me"}
                  onClick={() => setSpeaker("me")}
                  className={cx(
                    "rounded-full px-2 py-1 text-[10.5px] font-semibold transition",
                    speaker === "me"
                      ? "bg-white text-stone-800 shadow-sm dark:bg-[#2A2723] dark:text-stone-100"
                      : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  )}
                >
                  Yo / Resumen
                </button>
                <button
                  type="button"
                  aria-pressed={speaker === "contact"}
                  onClick={() => setSpeaker("contact")}
                  title={`Lo que te contó ${name}`}
                  className={cx(
                    "max-w-[8.5rem] truncate rounded-full px-2 py-1 text-[10.5px] font-semibold transition",
                    speaker === "contact"
                      ? "bg-white text-stone-800 shadow-sm dark:bg-[#2A2723] dark:text-stone-100"
                      : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  )}
                >
                  Dijo {name}
                </button>
              </div>
            )}

            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-label="Fecha de la charla"
              className="w-[6.2rem] shrink-0 rounded-full border border-stone-200 bg-white px-2 py-1 text-[11.5px] font-semibold text-stone-600 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-200/60 sm:w-[7.6rem] dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-200 dark:focus:border-indigo-400/50 dark:focus:ring-indigo-400/20"
            />

            <div className="scrollbar-none -mx-0.5 flex w-full min-w-0 items-center gap-1 overflow-x-auto px-0.5 py-0.5 sm:mx-0 sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0">
              <button
                type="button"
                aria-pressed={pendingOpen}
                onClick={() => setPendingOpen((value) => !value)}
                className={cx(
                  "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10.5px] font-semibold transition active:scale-[0.98]",
                  showPendingInput
                    ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                )}
              >
                <Flag className="h-3 w-3" aria-hidden="true" />
                {showPendingInput ? "Pendiente" : "+ Pendiente"}
              </button>
              {CHANNELS.map((option) => {
                const active = channel === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setChannel(option)}
                    className={cx(
                      "shrink-0 rounded-full px-2 py-1 text-[10.5px] font-semibold transition",
                      active
                        ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
                        : "bg-white text-stone-500 ring-1 ring-inset ring-stone-200 hover:text-stone-800 dark:bg-[#2A2723] dark:text-stone-400 dark:ring-white/[0.08] dark:hover:text-stone-200"
                    )}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {showPendingInput && (
            <div className="animate-fade-in">
              <label className="sr-only" htmlFor="chat-pending">
                Tema pendiente
              </label>
              <input
                id="chat-pending"
                value={pendingTopics}
                onChange={(event) => setPendingTopics(event.target.value)}
                placeholder="Ej. Preguntar por su viaje"
                className={cx(inputCls, "text-base sm:text-sm")}
              />
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Escribe qué hablaron o un resumen de la charla… (Enter para guardar)"
              aria-label="Resumen de la charla"
              className={cx(
                inputCls,
                "scrollbar-none max-h-[132px] resize-none py-2 text-base leading-5 sm:text-sm"
              )}
            />
            <button
              type="submit"
              disabled={!summary.trim() || saving}
              aria-label="Guardar charla"
              title="Guardar charla"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </form>
      </div>

      {editing && (
        <EditInteractionModal
          contact={contact}
          interaction={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onRefresh();
          }}
        />
      )}
    </section>
  );
}

/* ---------- Burbuja ---------- */

function NoteBubble({
  interaction,
  contact,
  me,
  mine,
  done,
  pendingBusy,
  taskSent,
  taskBusy,
  onTogglePending,
  onSendToTasks,
  onEdit,
  onDelete,
}: {
  interaction: Interaction;
  contact: ContactDetail;
  me: Contact | null;
  mine: boolean;
  done: boolean;
  pendingBusy: boolean;
  taskSent: boolean;
  taskBusy: boolean;
  onTogglePending: () => void;
  onSendToTasks: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const name = firstName(contact.name);
  const authorName = mine
    ? me
      ? `${firstName(me.name)} (Tú)`
      : "Tú"
    : name;
  const time = timeLabel(interaction);

  const bubbleCls = mine
    ? "rounded-2xl rounded-br-md bg-indigo-600 px-3 py-2 text-white shadow-sm dark:bg-indigo-500"
    : "rounded-2xl rounded-bl-md bg-white px-3 py-2 text-stone-800 ring-1 ring-stone-200/80 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED] dark:ring-white/[0.08]";

  const channelCls = mine
    ? "bg-white/15 text-white/90"
    : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400";

  const actionCls = mine
    ? "text-white/60 hover:bg-white/15 hover:text-white"
    : "text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

  return (
    <div className={cx("group flex items-end gap-2", mine ? "justify-end" : "justify-start")}>
      {!mine && (
        <Avatar
          name={contact.name}
          avatar={contact.avatar}
          circle={contact.circle}
          size="xs"
          className="mb-0.5"
        />
      )}

      <div className={cx("min-w-0 max-w-[85%] sm:max-w-[70%]", bubbleCls)}>
        <div className="flex items-center justify-between gap-2">
          <span
            className={cx(
              "min-w-0 truncate text-[11px] font-semibold",
              mine ? "text-white/90" : "text-stone-700 dark:text-stone-200"
            )}
          >
            {authorName}
          </span>
          {interaction.channel && (
            <span
              className={cx(
                "shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold",
                channelCls
              )}
            >
              {interaction.channel}
            </span>
          )}
        </div>

        <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed">
          {interaction.summary}
        </p>

        {interaction.pending_topics && (
          <div
            className={cx(
              "mt-2 rounded-xl px-2.5 py-2",
              mine
                ? "bg-white/[0.14] ring-1 ring-inset ring-white/25"
                : "bg-amber-50 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/10 dark:ring-amber-400/25"
            )}
          >
            <div
              className={cx(
                "flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.09em]",
                mine ? "text-white/80" : "text-amber-700 dark:text-amber-300"
              )}
            >
              <Flag className="h-2.5 w-2.5" aria-hidden="true" />
              Pendiente
            </div>
            <div className="mt-1 flex items-start gap-1.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                aria-label={
                  done
                    ? `Marcar como no hecho: ${interaction.pending_topics}`
                    : `Marcar como hecho: ${interaction.pending_topics}`
                }
                disabled={pendingBusy}
                onClick={onTogglePending}
                className={cx(
                  "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border transition disabled:opacity-50",
                  mine
                    ? "border-white/60 text-white"
                    : "border-amber-400/70 text-amber-700 dark:border-amber-400/50 dark:text-amber-300"
                )}
              >
                {done && <Check className="h-3 w-3" strokeWidth={3} />}
              </button>
              <span
                className={cx(
                  "min-w-0 break-words text-[12px] leading-snug",
                  mine ? "text-white/95" : "text-amber-900 dark:text-amber-100",
                  done && "line-through opacity-60"
                )}
              >
                {interaction.pending_topics}
              </span>
              <button
                type="button"
                onClick={onSendToTasks}
                disabled={taskSent || taskBusy}
                title="Enviar al tablero Tareas"
                aria-label={`Enviar al tablero Tareas: ${interaction.pending_topics}`}
                className={cx(
                  "ml-1 inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide transition disabled:cursor-default",
                  taskSent
                    ? mine
                      ? "bg-white/20 text-white"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : mine
                      ? "bg-white/20 text-white hover:bg-white/30"
                      : "bg-white text-amber-700 ring-1 ring-inset ring-amber-200 hover:bg-amber-100 dark:bg-white/[0.08] dark:text-amber-200 dark:ring-amber-400/30"
                )}
              >
                {taskBusy ? (
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                ) : taskSent ? (
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                ) : (
                  <ArrowUpRight className="h-2.5 w-2.5" strokeWidth={2.5} />
                )}
                {taskSent ? "En Tareas" : "Tarea"}
              </button>
            </div>
          </div>
        )}

        <div className={cx("mt-1 flex items-center justify-end gap-1")}>
          {confirming ? (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={onDelete}
                aria-label="Confirmar eliminación"
                className={cx(
                  "rounded-full p-0.5 transition",
                  mine
                    ? "text-white hover:bg-white/20"
                    : "text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
                )}
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                aria-label="Cancelar eliminación"
                className={cx(
                  "rounded-full p-0.5 transition",
                  mine
                    ? "text-white/70 hover:bg-white/20"
                    : "text-stone-400 hover:bg-stone-100 dark:text-stone-500 dark:hover:bg-white/[0.08]"
                )}
              >
                <X className="h-3 w-3" strokeWidth={3} />
              </button>
            </span>
          ) : (
            <span className="ml-auto flex items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <button
                type="button"
                onClick={onEdit}
                aria-label="Editar charla"
                title="Editar charla"
                className={cx("rounded-full p-1 transition", actionCls)}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                aria-label="Eliminar charla"
                title="Eliminar charla"
                className={cx("rounded-full p-1 transition", actionCls)}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          )}

          <span
            className={cx(
              "flex items-center gap-0.5 text-[9.5px]",
              mine ? "text-white/70" : "text-stone-400 dark:text-stone-500"
            )}
          >
            {time && <span className="tabular-nums">{time}</span>}
            {mine && <CheckCheck className="h-3 w-3" aria-hidden="true" />}
          </span>
        </div>
      </div>

      {mine && (
        <Avatar
          name={me?.name ?? "Tú"}
          avatar={me?.avatar ?? null}
          circle={me?.circle ?? contact.circle}
          size="xs"
          className="mb-0.5"
        />
      )}
    </div>
  );
}

/* ---------- Modal de edición ---------- */

function EditInteractionModal({
  contact,
  interaction,
  onClose,
  onSaved,
}: {
  contact: ContactDetail;
  interaction: Interaction;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isOwner = Boolean(contact.is_me);
  const [speaker, setSpeaker] = useState<InteractionSpeaker>(
    interaction.speaker ?? "me"
  );
  const [summary, setSummary] = useState(interaction.summary);
  const [channel, setChannel] = useState(interaction.channel ?? "En persona");
  const [date, setDate] = useState(interaction.date);
  const [pendingTopics, setPendingTopics] = useState(
    interaction.pending_topics ?? ""
  );
  const [pendingDone, setPendingDone] = useState(
    Boolean(interaction.pending_done)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!summary.trim()) {
      setError("El resumen de la charla es obligatorio.");
      return;
    }
    setSaving(true);
    try {
      await api.updateInteraction(interaction.id, {
        summary: summary.trim(),
        channel: channel || null,
        date: date || interaction.date,
        pending_topics: pendingTopics.trim() || null,
        pending_done: pendingTopics.trim() ? pendingDone : false,
        ...(isOwner ? {} : { speaker }),
      });
      toast.success("Charla actualizada");
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo actualizar la charla"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Editar charla"
      subtitle={`${dayLabel(date)} · ${firstName(contact.name)}`}
      onClose={onClose}
      size="md"
      onSubmit={submit}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={cx(btnSecondary, "px-3 py-2 text-[13px]")}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className={cx(btnPrimary, "px-3.5 py-2 text-[13px]")}
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Guardar cambios
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {!isOwner && (
          <div>
            <span className={labelCls}>¿Quién habla?</span>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100/80 p-1 dark:bg-white/[0.05]">
              {(
                [
                  { value: "me", label: "Yo" },
                  { value: "contact", label: firstName(contact.name) },
                ] as { value: InteractionSpeaker; label: string }[]
              ).map((option) => {
                const active = speaker === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSpeaker(option.value)}
                    className={cx(
                      "truncate rounded-lg px-2 py-1.5 text-[12px] font-semibold transition",
                      active
                        ? "bg-white text-indigo-700 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
                        : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className={labelCls} htmlFor="chat-edit-summary">
            Resumen *
          </label>
          <textarea
            id="chat-edit-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={4}
            className={cx(inputCls, "resize-y")}
            placeholder="¿De qué hablaron?"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={labelCls} htmlFor="chat-edit-channel">
              Canal
            </label>
            <select
              id="chat-edit-channel"
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
              className={inputCls}
            >
              {CHANNELS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="chat-edit-date">
              Fecha
            </label>
            <input
              id="chat-edit-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="chat-edit-pending">
            Tema pendiente
          </label>
          <input
            id="chat-edit-pending"
            value={pendingTopics}
            onChange={(event) => setPendingTopics(event.target.value)}
            className={inputCls}
            placeholder="Ej. Preguntar por su viaje"
          />
          {pendingTopics.trim() && (
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-stone-600 dark:text-stone-300">
              <input
                type="checkbox"
                checked={pendingDone}
                onChange={(event) => setPendingDone(event.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-indigo-600 accent-indigo-600"
              />
              Ya está hecho
            </label>
          )}
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
