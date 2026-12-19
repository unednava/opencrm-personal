import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Award,
  Crown,
  Film,
  Gift as GiftIcon,
  Lightbulb,
  Loader2,
  Music,
  Pencil,
  Plane,
  Plus,
  Sparkles,
  Sprout,
  Star,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ContactDetail, Preference } from "../../shared/types";
import {
  CATEGORY_GOAL,
  buildDiscoveryAlbum,
  normalizeCategoryKey,
  resolveBaseCategory,
  type DiscoveryCategoryGroup,
  type DiscoveryTone,
} from "../lib/discoveryAlbum";
import { api } from "../lib/api";
import { cardCls, cx, inputCls } from "../lib/ui";
import { DeleteButton } from "../components/primitives";
import { useToast } from "../lib/toast";

/* ---------- Tonos por categoría ---------- */

interface ToneStyle {
  iconBox: string;
  segment: string;
  revealed: string;
  accentText: string;
  prompt: string;
}

const TONE: Record<DiscoveryTone, ToneStyle> = {
  rose: {
    iconBox: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
    segment: "bg-rose-400 dark:bg-rose-400/80",
    revealed:
      "border-rose-200/70 bg-rose-50/60 dark:border-rose-400/20 dark:bg-rose-500/[0.09]",
    accentText: "text-rose-600 dark:text-rose-300",
    prompt:
      "border-rose-200/50 hover:border-rose-300 hover:bg-rose-50/40 dark:border-rose-400/15 dark:hover:border-rose-400/30 dark:hover:bg-rose-500/[0.06]",
  },
  indigo: {
    iconBox:
      "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
    segment: "bg-indigo-400 dark:bg-indigo-400/80",
    revealed:
      "border-indigo-200/70 bg-indigo-50/60 dark:border-indigo-400/20 dark:bg-indigo-500/[0.1]",
    accentText: "text-indigo-600 dark:text-indigo-300",
    prompt:
      "border-indigo-200/50 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-indigo-400/15 dark:hover:border-indigo-400/30 dark:hover:bg-indigo-500/[0.06]",
  },
  violet: {
    iconBox:
      "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
    segment: "bg-violet-400 dark:bg-violet-400/80",
    revealed:
      "border-violet-200/70 bg-violet-50/60 dark:border-violet-400/20 dark:bg-violet-500/[0.1]",
    accentText: "text-violet-600 dark:text-violet-300",
    prompt:
      "border-violet-200/50 hover:border-violet-300 hover:bg-violet-50/40 dark:border-violet-400/15 dark:hover:border-violet-400/30 dark:hover:bg-violet-500/[0.06]",
  },
  sky: {
    iconBox: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
    segment: "bg-sky-400 dark:bg-sky-400/80",
    revealed:
      "border-sky-200/70 bg-sky-50/60 dark:border-sky-400/20 dark:bg-sky-500/[0.1]",
    accentText: "text-sky-600 dark:text-sky-300",
    prompt:
      "border-sky-200/50 hover:border-sky-300 hover:bg-sky-50/40 dark:border-sky-400/15 dark:hover:border-sky-400/30 dark:hover:bg-sky-500/[0.06]",
  },
  amber: {
    iconBox: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
    segment: "bg-amber-400 dark:bg-amber-400/80",
    revealed:
      "border-amber-200/70 bg-amber-50/60 dark:border-amber-400/20 dark:bg-amber-500/[0.09]",
    accentText: "text-amber-700 dark:text-amber-300",
    prompt:
      "border-amber-200/50 hover:border-amber-300 hover:bg-amber-50/40 dark:border-amber-400/15 dark:hover:border-amber-400/30 dark:hover:bg-amber-500/[0.06]",
  },
  emerald: {
    iconBox:
      "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
    segment: "bg-emerald-400 dark:bg-emerald-400/80",
    revealed:
      "border-emerald-200/70 bg-emerald-50/60 dark:border-emerald-400/20 dark:bg-emerald-500/[0.09]",
    accentText: "text-emerald-600 dark:text-emerald-300",
    prompt:
      "border-emerald-200/50 hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-emerald-400/15 dark:hover:border-emerald-400/30 dark:hover:bg-emerald-500/[0.06]",
  },
  teal: {
    iconBox: "bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300",
    segment: "bg-teal-400 dark:bg-teal-400/80",
    revealed:
      "border-teal-200/70 bg-teal-50/60 dark:border-teal-400/20 dark:bg-teal-500/[0.09]",
    accentText: "text-teal-600 dark:text-teal-300",
    prompt:
      "border-teal-200/50 hover:border-teal-300 hover:bg-teal-50/40 dark:border-teal-400/15 dark:hover:border-teal-400/30 dark:hover:bg-teal-500/[0.06]",
  },
};

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  comida: UtensilsCrossed,
  entretenimiento: Film,
  musica: Music,
  planes: Plane,
  estilo: GiftIcon,
  detalles: Lightbulb,
};

const LEVEL_ICONS: Record<1 | 2 | 3 | 4, LucideIcon> = {
  1: Sprout,
  2: Sparkles,
  3: Award,
  4: Crown,
};

const LEVEL_BADGE: Record<1 | 2 | 3 | 4, string> = {
  1: "bg-indigo-50 text-indigo-600 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25",
  2: "bg-sky-50 text-sky-600 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25",
  3: "bg-violet-50 text-violet-600 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/25",
  4: "bg-amber-50 text-amber-600 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
};

type AlbumFilter = "all" | "pending" | "mastered";

interface NewSlotTarget {
  groupId: string;
  slotIndex: number;
  prompt: string;
}

export function ContactDiscoveryAlbum({
  contact,
  onRefresh,
}: {
  contact: ContactDetail;
  onRefresh: () => void;
}) {
  const toast = useToast();
  const isMe = Boolean(contact.is_me);

  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [filter, setFilter] = useState<AlbumFilter>("all");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [activeNew, setActiveNew] = useState<NewSlotTarget | null>(null);
  const [activeMore, setActiveMore] = useState<string | null>(null);
  const [activeEdit, setActiveEdit] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const album = useMemo(
    () => buildDiscoveryAlbum(contact.preferences, extraCategories, isMe),
    [contact.preferences, extraCategories, isMe]
  );
  const { summary } = album;

  const visibleGroups = useMemo(() => {
    if (filter === "pending") return album.categories.filter((c) => !c.mastered);
    if (filter === "mastered") return album.categories.filter((c) => c.mastered);
    return album.categories;
  }, [album.categories, filter]);

  const pendingCount = album.categories.filter((c) => !c.mastered).length;
  const masteredCount = album.categories.filter((c) => c.mastered).length;

  const celebrationTimer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (celebrationTimer.current) {
        window.clearTimeout(celebrationTimer.current);
      }
    };
  }, []);

  function celebrate(groupId: string) {
    setCelebrating(groupId);
    if (celebrationTimer.current) window.clearTimeout(celebrationTimer.current);
    celebrationTimer.current = window.setTimeout(
      () => setCelebrating(null),
      1800
    );
  }

  /* ---------- Gustos ---------- */

  async function addPreference(
    group: DiscoveryCategoryGroup,
    value: string,
    notes: string
  ) {
    const becameMastered =
      !group.mastered && group.items.length + 1 >= CATEGORY_GOAL;
    await api.addPreference(contact.id, {
      category: group.label,
      value,
      notes: notes || null,
    });
    setActiveNew(null);
    setActiveMore(null);
    setError(null);
    if (becameMastered) {
      celebrate(group.id);
      toast.success(`¡${group.label} dominada! ★`);
    } else {
      toast.success("Ficha revelada");
    }
    onRefresh();
  }

  async function updatePreference(pref: Preference, value: string, notes: string) {
    await api.updatePreference(pref.id, { value, notes: notes || null });
    setActiveEdit(null);
    setError(null);
    toast.success("Ficha actualizada");
    onRefresh();
  }

  async function removePreference(pref: Preference) {
    try {
      await api.deletePreference(pref.id);
      setError(null);
      toast.success("Ficha eliminada");
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo eliminar la ficha"
      );
    }
  }

  /* ---------- Nueva categoría ---------- */

  function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;
    setNewCategoryName("");
    setCreatingCategory(false);
    setError(null);

    const base = resolveBaseCategory(name);
    if (base) {
      // Si el nombre ya es una categoría base, saltamos a ella en vez de duplicar.
      setFilter("all");
      setActiveNew({ groupId: `base:${base.key}`, slotIndex: 0, prompt: "" });
      return;
    }

    const norm = normalizeCategoryKey(name);
    setExtraCategories((current) =>
      current.some((item) => normalizeCategoryKey(item) === norm)
        ? current
        : [...current, name]
    );
    setFilter("all");
    setActiveNew({ groupId: `custom:${norm}`, slotIndex: 0, prompt: "" });
  }

  const isMeLabel = isMe ? "tu" : "su";

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      {/* ---------- Columna izquierda: contexto y progreso ---------- */}
      <div className="min-w-0 space-y-4 lg:col-span-4">
        <KnowledgeCard summary={summary} />
        <NotesCard contact={contact} onRefresh={onRefresh} isMe={isMe} />
      </div>

      {/* ---------- Columna derecha: álbum ---------- */}
      <section className="min-w-0 space-y-3 lg:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
              Álbum de descubrimientos
            </h2>
            <p className="mt-0.5 text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
              Completa {CATEGORY_GOAL} fichas en cada categoría para dominarla.
              Haz clic en cualquier ranura vacía.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatingCategory((open) => !open)}
            aria-expanded={creatingCategory}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-600 shadow-sm transition hover:border-stone-300 hover:bg-stone-50 active:scale-[0.98] dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
          >
            <Plus
              className={cx(
                "h-3.5 w-3.5 transition-transform",
                creatingCategory && "rotate-45"
              )}
            />
            Nueva categoría
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FilterPill
            label="Todas"
            count={album.categories.length}
            active={filter === "all"}
            onClick={() => setFilter("all")}
          />
          <FilterPill
            label="Por completar"
            count={pendingCount}
            active={filter === "pending"}
            onClick={() => setFilter("pending")}
          />
          <FilterPill
            label="★ Dominadas"
            count={masteredCount}
            active={filter === "mastered"}
            onClick={() => setFilter("mastered")}
          />
        </div>

        {creatingCategory && (
          <form
            onSubmit={createCategory}
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-stone-300/80 bg-white/70 p-2 dark:border-white/[0.14] dark:bg-white/[0.03]"
          >
            <input
              autoFocus
              value={newCategoryName}
              onChange={(event) => setNewCategoryName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setCreatingCategory(false);
                  setNewCategoryName("");
                }
              }}
              maxLength={40}
              placeholder="Deportes, Mascotas, Hobbies…"
              aria-label="Nombre de la nueva categoría"
              className={cx(
                inputCls,
                "min-w-0 flex-1 py-1.5 text-base sm:text-[13px]"
              )}
            />
            <button
              type="submit"
              disabled={!newCategoryName.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <Plus className="h-3 w-3" />
              Crear
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingCategory(false);
                setNewCategoryName("");
              }}
              aria-label="Cancelar nueva categoría"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        )}

        {error && (
          <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {error}
          </p>
        )}

        {visibleGroups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300/70 px-4 py-8 text-center dark:border-white/[0.1]">
            <p className="text-[12.5px] font-semibold text-stone-600 dark:text-stone-300">
              {filter === "mastered"
                ? "Todavía no hay categorías dominadas"
                : "¡Álbum completo!"}
            </p>
            <p className="mt-1 text-[11.5px] text-stone-500 dark:text-stone-400">
              {filter === "mastered"
                ? `Completa ${CATEGORY_GOAL} fichas en una categoría para verla aquí.`
                : "Todas las categorías están dominadas. Puedes seguir sumando fichas."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {visibleGroups.map((group) => (
              <CategoryCard
                key={group.id}
                group={group}
                isMe={isMe}
                celebrating={celebrating === group.id}
                activeNew={
                  activeNew?.groupId === group.id ? activeNew : null
                }
                activeMore={activeMore === group.id}
                activeEdit={activeEdit}
                onOpenSlot={(slotIndex, prompt) => {
                  setActiveEdit(null);
                  setActiveMore(null);
                  setActiveNew({ groupId: group.id, slotIndex, prompt });
                }}
                onOpenMore={() => {
                  setActiveNew(null);
                  setActiveEdit(null);
                  setActiveMore(group.id);
                }}
                onEdit={(prefId) => {
                  setActiveNew(null);
                  setActiveMore(null);
                  setActiveEdit(prefId);
                }}
                onCancelForms={() => {
                  setActiveNew(null);
                  setActiveMore(null);
                  setActiveEdit(null);
                }}
                onAdd={(value, notes) =>
                  addPreference(group, value, notes)
                }
                onUpdate={(pref, value, notes) =>
                  updatePreference(pref, value, notes)
                }
                onDelete={removePreference}
              />
            ))}
          </div>
        )}

        <p className="px-1 text-[10.5px] text-stone-400 dark:text-stone-500">
          {isMe
            ? `Las fichas describen ${isMeLabel ? "tus" : ""} gustos y se usan para acertar con regalos y conversaciones.`
            : `Las fichas se usan para acertar con regalos y conversaciones con ${contact.name.split(" ")[0]}.`}
        </p>
      </section>
    </div>
  );
}

/* ---------- Tarjeta de nivel ---------- */

function KnowledgeCard({
  summary,
}: {
  summary: ReturnType<typeof buildDiscoveryAlbum>["summary"];
}) {
  const LevelIcon = LEVEL_ICONS[summary.level];

  return (
    <section className={cx(cardCls, "p-4")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-stone-400 dark:text-stone-500">
            Nivel de conocimiento
          </p>
          <h2 className="mt-1 text-[15px] font-bold leading-tight tracking-tight text-stone-900 dark:text-[#F5F2ED]">
            Nivel {summary.level} · {summary.title}
          </h2>
        </div>
        <span
          className={cx(
            "grid h-9 w-9 shrink-0 place-items-center rounded-full ring-1",
            LEVEL_BADGE[summary.level]
          )}
          title={`Nivel ${summary.level}`}
        >
          <LevelIcon className="h-4 w-4" />
        </span>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p className="text-[11.5px] font-semibold text-stone-600 dark:text-stone-300">
          <span className="tabular-nums">
            {summary.totalDiscovered} / {summary.baseGoal}
          </span>{" "}
          descubiertos
        </p>
        <p className="text-[10.5px] text-stone-400 dark:text-stone-500">
          {summary.masteredCount}{" "}
          {summary.masteredCount === 1 ? "categoría dominada" : "categorías dominadas"}
        </p>
      </div>

      <div className="mt-2 flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => {
          const filled = Math.max(
            0,
            Math.min(100, (summary.progressPercent - index * 25) * 4)
          );
          return (
            <div
              key={index}
              className="h-[5px] flex-1 overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.08]"
            >
              <div
                className="h-full rounded-full bg-indigo-500 transition-[width] duration-500 motion-reduce:transition-none dark:bg-indigo-400"
                style={{ width: `${filled}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between">
        {[1, 2, 3, 4].map((level) => (
          <span
            key={level}
            className={cx(
              "text-[9px] font-semibold tabular-nums",
              summary.level >= level
                ? "text-indigo-600 dark:text-indigo-300"
                : "text-stone-400 dark:text-stone-600"
            )}
          >
            Niv. {level}
          </span>
        ))}
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50/80 px-2.5 py-2 ring-1 ring-inset ring-amber-200/60 dark:bg-amber-500/[0.09] dark:ring-amber-400/20">
        <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
        <p className="text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-100/85">
          <strong className="font-bold">{summary.tip.highlight}</strong>{" "}
          {summary.tip.text}
        </p>
      </div>
    </section>
  );
}

/* ---------- Notas generales ---------- */

function NotesCard({
  contact,
  onRefresh,
  isMe = false,
}: {
  contact: ContactDetail;
  onRefresh: () => void;
  isMe?: boolean;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(contact.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft(contact.notes ?? "");
  }, [contact.notes]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateContact(contact.id, { notes: draft.trim() || null });
      setEditing(false);
      toast.success("Notas actualizadas");
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron guardar las notas"
      );
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    setDraft(contact.notes ?? "");
    setEditing(false);
    setError(null);
  }

  return (
    <section className={cx(cardCls, "p-4")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
          Notas generales
        </h2>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
          >
            <Pencil className="h-3 w-3" />
            Editar
          </button>
        )}
      </div>

      {editing ? (
        <div className="mt-2.5 space-y-2">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
              if (event.key === "Escape") {
                event.preventDefault();
                cancel();
                return;
              }
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void save();
              }
            }}
            rows={5}
            maxLength={2000}
            placeholder={
              isMe
                ? "Lo que quieras recordar de ti…"
                : "Lo que quieres recordar de esta persona…"
            }
            aria-label="Notas generales"
            className={cx(inputCls, "resize-y text-base sm:text-[13px]")}
          />
          {error && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-1.5">
            <span className="mr-auto hidden text-[10px] text-stone-400 sm:inline dark:text-stone-500">
              Ctrl/Cmd + Enter guarda
            </span>
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold text-stone-500 transition hover:bg-stone-100 disabled:opacity-50 dark:text-stone-400 dark:hover:bg-white/[0.08]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {saving ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : null}
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 block w-full cursor-text rounded-xl px-0.5 py-0.5 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-300"
          aria-label="Editar notas generales"
        >
          {contact.notes ? (
            <p className="whitespace-pre-line text-[12.5px] leading-relaxed text-stone-600 dark:text-stone-300">
              {contact.notes}
            </p>
          ) : (
            <p className="rounded-xl border border-dashed border-stone-200 px-2.5 py-3 text-[11.5px] text-stone-400 dark:border-white/[0.1] dark:text-stone-500">
              {isMe
                ? "Sin notas todavía. Haz clic aquí para anotar lo que quieras recordar de ti."
                : "Sin notas todavía. Haz clic aquí para anotar contexto útil para la próxima charla."}
            </p>
          )}
        </button>
      )}
    </section>
  );
}

/* ---------- Tarjeta de categoría ---------- */

function CategoryCard({
  group,
  isMe,
  celebrating,
  activeNew,
  activeMore,
  activeEdit,
  onOpenSlot,
  onOpenMore,
  onEdit,
  onCancelForms,
  onAdd,
  onUpdate,
  onDelete,
}: {
  group: DiscoveryCategoryGroup;
  isMe: boolean;
  celebrating: boolean;
  activeNew: NewSlotTarget | null;
  activeMore: boolean;
  activeEdit: string | null;
  onOpenSlot: (slotIndex: number, prompt: string) => void;
  onOpenMore: () => void;
  onEdit: (prefId: string) => void;
  onCancelForms: () => void;
  onAdd: (value: string, notes: string) => Promise<void>;
  onUpdate: (
    pref: Preference,
    value: string,
    notes: string
  ) => Promise<void>;
  onDelete: (pref: Preference) => Promise<void>;
}) {
  const tone = TONE[group.tone];
  const Icon = group.baseKey
    ? (CATEGORY_ICONS[group.baseKey] ?? Sparkles)
    : Sparkles;
  const count = group.items.length;
  const emptySlots = Math.max(0, CATEGORY_GOAL - count);
  const subtitle = group.mastered
    ? "Categoría dominada"
    : group.almostMastered
      ? "¡Falta 1 para dominar!"
      : `${Math.min(count, CATEGORY_GOAL)} de ${CATEGORY_GOAL} descubiertos`;

  return (
    <article
      className={cx(
        "flex min-w-0 flex-col rounded-2xl border bg-white p-3 transition duration-300 motion-reduce:transition-none dark:bg-[#211F1C]",
        group.mastered
          ? "border-amber-300/60 shadow-[0_0_0_1px_rgba(251,191,36,0.08)] dark:border-amber-400/20"
          : "border-stone-200/75 dark:border-white/[0.08]",
        celebrating &&
          "ring-2 ring-amber-300/70 shadow-[0_0_24px_rgba(251,191,36,0.18)] dark:ring-amber-400/40"
      )}
    >
      <header className="flex items-start gap-2">
        <span
          className={cx(
            "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
            tone.iconBox
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[12.5px] font-bold leading-tight text-stone-900 dark:text-[#F5F2ED]">
            {group.label}
          </h3>
          <p
            className={cx(
              "mt-0.5 truncate text-[10.5px] font-medium",
              group.almostMastered && !group.mastered
                ? tone.accentText
                : group.mastered
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-stone-400 dark:text-stone-500"
            )}
          >
            {subtitle}
          </p>
        </div>
        {group.mastered ? (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25"
            title="Categoría dominada"
          >
            <Star className="h-2.5 w-2.5 fill-current" />
            {count}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-500 dark:bg-white/[0.07] dark:text-stone-400">
            {count}/{CATEGORY_GOAL}
          </span>
        )}
      </header>

      <div className="mt-2 flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className={cx(
              "h-[3px] flex-1 rounded-full",
              index < count
                ? tone.segment
                : "bg-stone-200/70 dark:bg-white/[0.08]"
            )}
          />
        ))}
      </div>

      <div className="mt-2.5 space-y-1.5">
        {group.items.map((pref) => {
          const editing = activeEdit === pref.id;
          if (editing) {
            return (
              <SlotForm
                key={pref.id}
                initialValue={pref.value}
                initialNotes={pref.notes ?? ""}
                submitLabel="Guardar cambios"
                onSave={(value, notes) => onUpdate(pref, value, notes)}
                onCancel={onCancelForms}
              />
            );
          }
          return (
            <div
              key={pref.id}
              className={cx(
                "group/slot relative flex items-start gap-1 rounded-xl border px-2.5 py-[7px] transition motion-safe:animate-none",
                tone.revealed
              )}
            >
              <button
                type="button"
                onClick={() => onEdit(pref.id)}
                aria-label={`Editar ficha: ${pref.value}`}
                className="min-w-0 flex-1 rounded-lg pr-14 text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                <p className="break-words text-[12.5px] font-semibold leading-snug text-stone-800 dark:text-stone-50">
                  {pref.value}
                </p>
                {pref.notes && (
                  <p className="mt-0.5 break-words text-[10.5px] leading-snug opacity-75 dark:opacity-80">
                    {pref.notes}
                  </p>
                )}
              </button>
              <div className="absolute right-1 top-1 flex items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover/slot:opacity-100 sm:group-focus-within/slot:opacity-100">
                <button
                  type="button"
                  onClick={() => onEdit(pref.id)}
                  aria-label={`Editar ficha: ${pref.value}`}
                  className="grid h-6 w-6 place-items-center rounded-lg text-stone-400 transition hover:bg-white/70 hover:text-stone-700 dark:text-stone-400 dark:hover:bg-white/[0.1] dark:hover:text-stone-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <DeleteButton
                  label={`Eliminar ficha: ${pref.value}`}
                  onDelete={() => onDelete(pref)}
                />
              </div>
            </div>
          );
        })}

        {Array.from({ length: emptySlots }).map((_, offset) => {
          const slotIndex = count + offset;
          const prompt =
            group.prompts[Math.min(slotIndex, group.prompts.length - 1)];
          const open =
            activeNew &&
            activeNew.groupId === group.id &&
            activeNew.slotIndex === slotIndex;
          if (open) {
            return (
              <SlotForm
                key={`new-${slotIndex}`}
                submitLabel="Guardar ficha"
                placeholder={prompt}
                onSave={onAdd}
                onCancel={onCancelForms}
              />
            );
          }
          return (
            <button
              key={`slot-${slotIndex}`}
              type="button"
              onClick={() => onOpenSlot(slotIndex, prompt)}
              className={cx(
                "flex w-full items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-[7px] text-left transition active:scale-[0.995]",
                tone.prompt
              )}
            >
              <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold text-stone-500 ring-1 ring-inset ring-stone-300 dark:text-stone-400 dark:ring-white/[0.16]">
                ?
              </span>
              <span className="min-w-0 text-[10.5px] leading-snug text-stone-600 dark:text-stone-400">
                {prompt}
              </span>
            </button>
          );
        })}

        {activeMore && (
          <SlotForm
            submitLabel="Añadir ficha"
            placeholder={`Otra ficha de ${group.label.toLowerCase()}`}
            onSave={onAdd}
            onCancel={onCancelForms}
          />
        )}

        {count >= CATEGORY_GOAL && !activeMore && (
          <button
            type="button"
            onClick={onOpenMore}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-semibold text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-white/[0.08] dark:hover:text-stone-100"
          >
            <Plus className="h-3 w-3" />
            Añadir otra ficha
          </button>
        )}
      </div>

      {isMe && count === 0 && (
        <p className="mt-1.5 text-[10px] text-stone-400 dark:text-stone-500">
          Anota lo que te define para regalos y planes.
        </p>
      )}
    </article>
  );
}

/* ---------- Formulario inline de ranura ---------- */

function SlotForm({
  initialValue = "",
  initialNotes = "",
  submitLabel,
  placeholder = "Gusto o preferencia",
  onSave,
  onCancel,
}: {
  initialValue?: string;
  initialNotes?: string;
  submitLabel: string;
  placeholder?: string;
  onSave: (value: string, notes: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [notes, setNotes] = useState(initialNotes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (saving) return;
    const cleanValue = value.trim();
    if (!cleanValue) {
      setError("Escribe el gusto para guardarlo.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(cleanValue, notes.trim());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la ficha"
      );
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
      className="space-y-1.5 rounded-xl border border-stone-200 bg-white p-2 shadow-sm dark:border-white/[0.12] dark:bg-[#25221E]"
    >
      <input
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={120}
        placeholder={placeholder}
        aria-label="Gusto o preferencia"
        className={cx(
          inputCls,
          "border-transparent bg-stone-50 py-1.5 text-base shadow-none focus:bg-white sm:text-[12.5px] dark:border-transparent dark:bg-white/[0.06] dark:focus:bg-[#2A2723]"
        )}
      />
      <input
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        maxLength={240}
        placeholder="Detalle opcional"
        aria-label="Detalle de la ficha"
        className={cx(
          inputCls,
          "border-transparent bg-stone-50 py-1.5 text-base shadow-none focus:bg-white sm:text-[12.5px] dark:border-transparent dark:bg-white/[0.06] dark:focus:bg-[#2A2723]"
        )}
      />
      {error && (
        <p className="px-0.5 text-[10.5px] font-medium text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg px-2 py-1 text-[10.5px] font-semibold text-stone-500 transition hover:bg-stone-100 disabled:opacity-50 dark:text-stone-400 dark:hover:bg-white/[0.08]"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[10.5px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/* ---------- Píldoras de filtro ---------- */

function FilterPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98]",
        active
          ? "bg-stone-900 text-white shadow-sm dark:bg-[#F5F2ED] dark:text-[#211F1C]"
          : "bg-stone-100 text-stone-600 hover:bg-stone-200/70 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]"
      )}
    >
      {label}
      <span
        className={cx(
          "rounded-full px-1 text-[9.5px] font-bold tabular-nums",
          active
            ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#211F1C]"
            : "bg-white/70 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400"
        )}
      >
        {count}
      </span>
    </button>
  );
}
