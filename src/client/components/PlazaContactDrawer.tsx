import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Footprints,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Send,
  StickyNote,
  X,
} from "lucide-react";
import type { Contact } from "../../shared/types";
import type { PlazaContactSummary, PlazaSignal } from "../lib/plazaEngine";
import { api } from "../lib/api";
import { todayISO } from "../lib/format";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { Avatar, CircleBadge, TagChip } from "./primitives";
import { useToast } from "../lib/toast";

export interface PlazaContactDrawerProps {
  summary: PlazaContactSummary | null;
  allContacts: Map<string, Contact>;
  onClose: () => void;
  onSelectContact: (id: string) => void;
  onEditContact: (contact: Contact) => void;
  onOpenFullProfile: (id: string) => void;
  onInteractionLogged: (contactId: string) => void;
  onNotesSaved: () => void;
  onMoveInPlaza?: () => void;
}

const NOTE_CHANNELS = [
  "WhatsApp",
  "Llamada",
  "En persona",
  "Correo",
  "Otro",
] as const;

const ICON_BTN =
  "grid h-8 w-8 shrink-0 place-items-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-300 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200";

const QUICK_LOG_BTN =
  "inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:focus-visible:ring-emerald-400/50";

const signalTone: Record<PlazaSignal["kind"], string> = {
  birthday:
    "bg-pink-50 text-pink-700 ring-pink-200/80 dark:bg-pink-500/15 dark:text-pink-300 dark:ring-pink-400/25",
  followup:
    "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
  task: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25",
  debt: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
};

export function PlazaContactDrawer(props: PlazaContactDrawerProps) {
  if (!props.summary) return null;
  // La llave reinicia notas y formularios al saltar de una persona a otra.
  return <DrawerContent key={props.summary.contact.id} {...props} summary={props.summary} />;
}

function DrawerContent({
  summary,
  allContacts,
  onClose,
  onSelectContact,
  onEditContact,
  onOpenFullProfile,
  onInteractionLogged,
  onNotesSaved,
  onMoveInPlaza,
}: PlazaContactDrawerProps & { summary: PlazaContactSummary }) {
  const toast = useToast();
  const contact = summary.contact;

  const [noteOpen, setNoteOpen] = useState(false);
  const [channel, setChannel] = useState<string>(NOTE_CHANNELS[0]);
  const [chatNote, setChatNote] = useState("");
  const [notesDraft, setNotesDraft] = useState(contact.notes ?? "");
  const [logging, setLogging] = useState(false);
  const [savingChat, setSavingChat] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  // En escritorio el panel vive en el flujo de la página: no bloquea el scroll.
  const [isDesktop, setIsDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches
  );

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const handleChange = () => setIsDesktop(query.matches);
    handleChange();
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);

    if (isDesktop) {
      return () => document.removeEventListener("keydown", handleKey);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, isDesktop]);

  const notesDirty = notesDraft.trim() !== (contact.notes ?? "").trim();

  const related = summary.relatedIds
    .map((id) => allContacts.get(id))
    .filter((item): item is Contact => Boolean(item));

  const logQuickChat = async () => {
    if (logging) return;
    setLogging(true);
    try {
      await api.addInteraction(contact.id, {
        date: todayISO(),
        channel: "Charla",
        summary: "Saludo rápido registrado desde Plaza CRM",
      });
      toast.success(`Charla con ${contact.name} registrada`);
      onInteractionLogged(contact.id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo registrar la charla"
      );
    } finally {
      setLogging(false);
    }
  };

  const saveChatNote = async () => {
    const summaryText = chatNote.trim();
    if (!summaryText || savingChat) return;
    setSavingChat(true);
    try {
      await api.addInteraction(contact.id, {
        date: todayISO(),
        channel,
        summary: summaryText,
      });
      setChatNote("");
      setNoteOpen(false);
      toast.success("Nota de charla guardada");
      onInteractionLogged(contact.id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo guardar la nota"
      );
    } finally {
      setSavingChat(false);
    }
  };

  const saveNotes = async () => {
    if (!notesDirty || savingNotes) return;
    setSavingNotes(true);
    try {
      await api.updateContact(contact.id, {
        notes: notesDraft.trim() || null,
      });
      toast.success("Notas guardadas");
      onNotesSaved();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudieron guardar las notas"
      );
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <>
      {/* Fondo semitransparente solo en móvil */}
      <div
        className="animate-fade-in fixed inset-0 z-30 bg-stone-900/45 backdrop-blur-sm lg:hidden dark:bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role={isDesktop ? "complementary" : "dialog"}
        aria-modal={isDesktop ? undefined : true}
        aria-label={`Ficha de ${contact.name}`}
        className={cx(
          "animate-sheet-up fixed inset-x-0 bottom-0 z-40 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl border border-stone-200/80 bg-[#FBF8F3]/97 shadow-[0_-8px_40px_-12px_rgba(68,44,20,0.28)] backdrop-blur-xl",
          "dark:border-white/[0.08] dark:bg-[#211F1C]/97 dark:shadow-[0_-8px_40px_-12px_rgba(0,0,0,0.6)]",
          "lg:static lg:z-auto lg:max-h-[calc(100vh-11rem)] lg:w-[340px] lg:shrink-0 lg:animate-none lg:rounded-3xl lg:bg-white/95 lg:shadow-lg",
          "dark:lg:bg-[#211F1C]/95"
        )}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-stone-300 dark:bg-[#34302B] lg:hidden" />

        {/* Cabecera */}
        <div className="flex items-start gap-3 border-b border-stone-100 px-4 py-3.5 dark:border-white/[0.06]">
          <Avatar
            name={contact.name}
            avatar={contact.avatar}
            circle={contact.circle}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
              {contact.name}
            </h2>
            {contact.nickname && (
              <p className="truncate text-xs text-stone-500 dark:text-stone-400">
                «{contact.nickname}»
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <CircleBadge circle={contact.circle} />
              {contact.city && (
                <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{contact.city}</span>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha"
            className={ICON_BTN}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo desplazable */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
          {/* Tip de escritorio: mover caminando por la plaza */}
          <div className="hidden rounded-2xl bg-amber-50/80 px-3 py-2 text-[11px] leading-4 text-amber-800 ring-1 ring-amber-200/70 lg:block dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20">
            💡 Tip: Haz clic en cualquier punto de la plaza para caminar hacia
            allá.
          </div>

          {contact.tags && contact.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {contact.tags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
            </div>
          )}

          {/* Señales del CRM */}
          {summary.signals.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {summary.signals.map((signal, index) => (
                <span
                  key={`${signal.kind}-${index}`}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset",
                    signalTone[signal.kind]
                  )}
                >
                  <span aria-hidden="true">{signal.emoji}</span>
                  {signal.label}
                </span>
              ))}
            </div>
          )}

          {/* Charla rápida */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void logQuickChat()}
              disabled={logging}
              className={QUICK_LOG_BTN}
            >
              {logging ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Hablé hoy 👋
            </button>

            <button
              type="button"
              onClick={() => setNoteOpen((open) => !open)}
              aria-expanded={noteOpen}
              className={cx(
                btnSecondary,
                "w-full gap-1.5 text-xs",
                noteOpen && "border-indigo-200 dark:border-indigo-400/30"
              )}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {noteOpen ? "Ocultar nota de charla" : "Agregar nota de charla"}
            </button>

            {noteOpen && (
              <div className="animate-fade-in space-y-2 rounded-2xl bg-white/70 p-3 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/[0.08]">
                <div className="flex flex-wrap gap-1.5">
                  {NOTE_CHANNELS.map((option) => {
                    const selected = channel === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setChannel(option)}
                        aria-pressed={selected}
                        className={cx(
                          "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98]",
                          selected
                            ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                            : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:text-stone-300 dark:hover:bg-[#34302B]"
                        )}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>

                <input
                  className={inputCls}
                  value={chatNote}
                  onChange={(event) => setChatNote(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void saveChatNote();
                    }
                  }}
                  placeholder="¿De qué hablaron?"
                  maxLength={300}
                />

                <button
                  type="button"
                  onClick={() => void saveChatNote()}
                  disabled={!chatNote.trim() || savingChat}
                  className={cx(btnPrimary, "w-full gap-1.5 text-xs")}
                >
                  {savingChat ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Guardar charla
                </button>
              </div>
            )}
          </div>

          {/* Notas rápidas */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                <StickyNote className="h-3.5 w-3.5" />
                Notas rápidas
              </span>
              {notesDirty && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-300">
                  Sin guardar
                </span>
              )}
            </div>
            <textarea
              className={cx(inputCls, "min-h-[80px] resize-y text-[13px]")}
              value={notesDraft}
              onChange={(event) => setNotesDraft(event.target.value)}
              placeholder="Algo que quieras recordar de esta persona…"
              maxLength={2000}
            />
            <button
              type="button"
              onClick={() => void saveNotes()}
              disabled={!notesDirty || savingNotes}
              className={cx(btnSecondary, "mt-1.5 w-full gap-1.5 text-xs")}
            >
              {savingNotes ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Guardar notas
            </button>
          </div>

          {/* Personas relacionadas */}
          {related.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                En la plaza con
              </p>
              <div className="flex flex-wrap gap-1.5">
                {related.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onSelectContact(person.id)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-stone-200 bg-white/80 py-1 pl-1 pr-2.5 text-[11px] font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white active:scale-[0.98] dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-stone-200 dark:hover:border-white/[0.16] dark:hover:bg-white/[0.1]"
                  >
                    <Avatar
                      name={person.name}
                      avatar={person.avatar}
                      circle={person.circle}
                      size="xs"
                    />
                    <span className="truncate">{person.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Acciones inferiores */}
        <div className="grid grid-cols-2 gap-2 border-t border-stone-100 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 dark:border-white/[0.06] lg:pb-3">
          {onMoveInPlaza && (
            <button
              type="button"
              onClick={onMoveInPlaza}
              className={cx(btnSecondary, "col-span-2 gap-1.5 text-xs lg:hidden")}
            >
              <Footprints className="h-3.5 w-3.5" />
              Mover en la plaza
            </button>
          )}
          <button
            type="button"
            onClick={() => onEditContact(contact)}
            className={cx(btnSecondary, "gap-1.5 px-2 text-xs")}
          >
            <Pencil className="h-3.5 w-3.5" />
            Editar / Avatar
          </button>
          <button
            type="button"
            onClick={() => onOpenFullProfile(contact.id)}
            className={cx(btnPrimary, "gap-1.5 px-2 text-xs")}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Ficha completa
          </button>
        </div>
      </aside>
    </>
  );
}
