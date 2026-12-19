import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Clock3,
  LayoutGrid,
  MapPin,
  Plus,
  Rows3,
  Search,
  SearchX,
  SlidersHorizontal,
  Tag as TagIcon,
  UserCheck,
  X,
} from "lucide-react";
import type { Circle, Contact } from "../../shared/types";
import { CIRCLES } from "../../shared/types";
import { api } from "../lib/api";
import { crmQueryKeys } from "../lib/queryClient";
import { formatTuRelation } from "../../shared/ownerRelations";
import { relativeToToday } from "../lib/format";
import {
  btnPrimary,
  btnSecondary,
  circleTheme,
  cx,
  inputCls,
} from "../lib/ui";
import {
  Avatar,
  CircleBadge,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonCard,
  TagChip,
} from "../components/primitives";

type CircleFilter = Circle | "Todos";
type ViewMode = "cards" | "list";

const TAG_FALLBACK = "#6366f1";

function tagColor(color?: string): string {
  return color && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : TAG_FALLBACK;
}

export function DirectoryPage({
  onOpenContact,
  onCreate,
}: {
  refreshKey: number;
  onOpenContact: (id: string) => void;
  onCreate: () => void;
}) {
  const contactsQuery = useQuery({
    queryKey: crmQueryKeys.contacts(),
    queryFn: async () => (await api.getContacts()).contacts,
  });
  const tagsQuery = useQuery({
    queryKey: crmQueryKeys.tags(),
    queryFn: async () => (await api.getTags()).tags,
  });
  const contacts = contactsQuery.data ?? null;
  const tags = tagsQuery.data ?? [];
  const loading = contactsQuery.isPending || tagsQuery.isPending;
  const error =
    contactsQuery.error instanceof Error
      ? contactsQuery.error.message
      : tagsQuery.error instanceof Error
        ? tagsQuery.error.message
        : contactsQuery.isError || tagsQuery.isError
          ? "No se pudo cargar el directorio"
          : null;

  const [query, setQuery] = useState("");
  const [circle, setCircle] = useState<CircleFilter>("Todos");
  const [tagId, setTagId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("cards");

  function retryLoad() {
    void contactsQuery.refetch();
    void tagsQuery.refetch();
  }

  const circleCounts = useMemo(() => {
    const counts: Record<Circle, number> = {
      Familia: 0,
      Amigos: 0,
      Conocidos: 0,
      Trabajo: 0,
    };
    for (const contact of contacts ?? []) counts[contact.circle] += 1;
    return counts;
  }, [contacts]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (contacts ?? []).filter((contact) => {
      const haystack = [
        contact.name,
        contact.nickname,
        contact.city,
        contact.notes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const matchesQuery = !term || haystack.includes(term);
      const matchesCircle = circle === "Todos" || contact.circle === circle;
      const matchesTag =
        !tagId || (contact.tags ?? []).some((tag) => tag.id === tagId);
      return matchesQuery && matchesCircle && matchesTag;
    });
  }, [contacts, query, circle, tagId]);

  const hasFilters = query.trim() !== "" || circle !== "Todos" || tagId !== null;

  function clearFilters() {
    setQuery("");
    setCircle("Todos");
    setTagId(null);
  }

  if (loading && contacts === null) {
    return (
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="h-3 w-28 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
          <div className="h-7 w-44 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
        </div>
        <SkeletonCard className="h-32" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <SkeletonCard key={index} className="h-40" />
          ))}
        </div>
      </div>
    );
  }

  if (contacts === null) {
    return (
      <ErrorBanner
        message={error ?? "No se pudo cargar el directorio"}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Directorio"
        title="Tu gente"
        subtitle={`${contacts.length} ${
          contacts.length === 1 ? "persona" : "personas"
        } en tu círculo.`}
        actions={
          <div className="hidden sm:block">
            <button type="button" onClick={onCreate} className={btnPrimary}>
              <Plus className="h-4 w-4" />
              Nuevo contacto
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={retryLoad} />}

      <section className="space-y-3 rounded-3xl border border-stone-200/80 bg-white/95 p-3 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_28px_-14px_rgba(68,44,20,0.12)] dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none sm:p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nombre, apodo, ciudad o notas…"
            aria-label="Buscar contactos"
            className={cx(inputCls, "pl-9 pr-9")}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
          <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5">
            <FilterPill
              active={circle === "Todos"}
              onClick={() => setCircle("Todos")}
              label="Todos"
              count={contacts.length}
            />
            {CIRCLES.map((option) => (
              <FilterPill
                key={option}
                active={circle === option}
                onClick={() => setCircle(option)}
                label={option}
                count={circleCounts[option]}
                dotClass={circleTheme[option].dot}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-stone-200/80 pt-3 dark:border-white/[0.08]">
          <span className="mr-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
            <TagIcon className="h-3 w-3" />
            Etiquetas
          </span>
          <button
            type="button"
            onClick={() => setTagId(null)}
            className={cx(
              "rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition",
              tagId === null
                ? "bg-stone-800 text-white ring-stone-800 dark:bg-[#F5F2ED] dark:text-stone-900 dark:ring-[#F5F2ED]"
                : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.1] dark:hover:bg-[#34302B]"
            )}
          >
            Todas
          </button>
          {tags.map((tag) => {
            const color = tagColor(tag.color);
            const active = tagId === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => setTagId(active ? null : tag.id)}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition dark:brightness-150 dark:saturate-150"
                style={{
                  color: active ? "#ffffff" : color,
                  backgroundColor: active ? color : `${color}14`,
                  borderColor: active ? color : `${color}33`,
                }}
              >
                {tag.name}
                {typeof tag.count === "number" && (
                  <span
                    className="rounded-full px-1 text-[10px] font-bold tabular-nums"
                    style={{
                      backgroundColor: active ? "#ffffff33" : `${color}1a`,
                    }}
                  >
                    {tag.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
          {filtered.length}{" "}
          {filtered.length === 1 ? "resultado" : "resultados"}
          {hasFilters && " con los filtros actuales"}
        </p>
        <div className="flex items-center gap-2">
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"
            >
              Limpiar filtros
            </button>
          )}
          <ViewToggle view={view} onChange={setView} />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin resultados"
          description={
            hasFilters
              ? "Prueba con otro nombre, círculo o etiqueta."
              : "Todavía no tienes contactos. Crea el primero para empezar."
          }
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className={btnSecondary}
              >
                Limpiar filtros
              </button>
            ) : (
              <button type="button" onClick={onCreate} className={btnPrimary}>
                <Plus className="h-4 w-4" />
                Nuevo contacto
              </button>
            )
          }
        />
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((contact) => (
            <ContactCard
              key={contact.id}
              contact={contact}
              onOpen={() => onOpenContact(contact.id)}
            />
          ))}
        </div>
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-stone-200/80 bg-white/95 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_28px_-14px_rgba(68,44,20,0.12)] dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none">
          {filtered.map((contact, index) => (
            <ContactRow
              key={contact.id}
              contact={contact}
              divider={index > 0}
              onOpen={() => onOpenContact(contact.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Vistas ---------- */

function MeBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25">
      <UserCheck className="h-2.5 w-2.5" />
      Tú
    </span>
  );
}

function ContactCard({
  contact,
  onOpen,
}: {
  contact: Contact;
  onOpen: () => void;
}) {
  const theme = circleTheme[contact.circle];
  const last = relativeToToday(contact.last_contact_at);
  const relationLabel = contact.is_me
    ? null
    : formatTuRelation(contact.me_relation);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        "group relative flex flex-col overflow-hidden rounded-3xl border border-stone-200/80 bg-white/95 p-4 text-left shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_28px_-14px_rgba(68,44,20,0.12)] transition hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(68,44,20,0.05),0_18px_40px_-18px_rgba(68,44,20,0.3)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none dark:hover:bg-[#252320]",
        contact.is_me &&
          "ring-1 ring-indigo-200/80 dark:ring-indigo-400/25"
      )}
    >
      <span
        className={cx(
          "pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r opacity-70 transition group-hover:opacity-100",
          theme.gradient
        )}
      />

      <div className="flex items-start gap-3">
        <Avatar
          name={contact.name}
          avatar={contact.avatar}
          circle={contact.circle}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <p className="truncate text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
                {contact.name}
              </p>
              {contact.is_me && <MeBadge />}
            </span>
            <CircleBadge circle={contact.circle} />
          </div>
          <p className="truncate text-xs text-stone-500 dark:text-stone-400">
            {contact.nickname ? `«${contact.nickname}»` : "Sin apodo"}
          </p>
          {relationLabel && (
            <p className="mt-0.5 truncate text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              {relationLabel}
            </p>
          )}
          <p className="mt-1.5 flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
            <MapPin className="h-3 w-3 shrink-0 text-stone-400 dark:text-stone-500" />
            <span className="truncate">{contact.city ?? "Sin ciudad"}</span>
          </p>
        </div>
      </div>

      <div className="mt-3 flex min-h-5 flex-wrap gap-1">
        {(contact.tags ?? []).length > 0 ? (
          contact.tags!.map((tag) => <TagChip key={tag.id} tag={tag} />)
        ) : (
          <span className="text-[11px] text-stone-400 dark:text-stone-500">
            Sin etiquetas
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5 dark:border-white/[0.06]">
        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100/80 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-white/[0.07] dark:text-stone-300">
          <Clock3 className="h-3 w-3 text-stone-400 dark:text-stone-500" />
          {last.label}
        </span>
        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 transition group-hover:gap-1.5 dark:text-indigo-300">
          Ver ficha
          <ChevronRight className="h-3 w-3" />
        </span>
      </div>
    </button>
  );
}

function ContactRow({
  contact,
  divider,
  onOpen,
}: {
  contact: Contact;
  divider: boolean;
  onOpen: () => void;
}) {
  const last = relativeToToday(contact.last_contact_at);
  const theme = circleTheme[contact.circle];
  const relationLabel = contact.is_me
    ? null
    : formatTuRelation(contact.me_relation);

  return (
    <li
      className={cx(
        divider && "border-t border-stone-200/70 dark:border-white/[0.06]"
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-stone-50/80 dark:hover:bg-white/[0.04] sm:px-4"
      >
        <Avatar
          name={contact.name}
          avatar={contact.avatar}
          circle={contact.circle}
          size="sm"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-stone-900 dark:text-[#F5F2ED]">
              {contact.name}
            </span>
            {contact.is_me && <MeBadge />}
            {relationLabel && (
              <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                {relationLabel}
              </span>
            )}
            {contact.nickname && (
              <span className="hidden truncate text-xs text-stone-400 dark:text-stone-500 sm:inline">
                «{contact.nickname}»
              </span>
            )}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
            <span className={cx("h-1.5 w-1.5 rounded-full", theme.dot)} />
            <span className="truncate">{contact.circle}</span>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <span className="truncate">{contact.city ?? "Sin ciudad"}</span>
          </span>
        </span>
        <span className="hidden shrink-0 items-center gap-1 text-[11px] text-stone-500 dark:text-stone-400 sm:flex">
          <Clock3 className="h-3 w-3 text-stone-400 dark:text-stone-500" />
          {last.label}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500 dark:text-stone-600 dark:group-hover:text-stone-300" />
      </button>
    </li>
  );
}

function ViewToggle({
  view,
  onChange,
}: {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
}) {
  return (
    <div
      className="inline-flex shrink-0 rounded-xl bg-stone-100/80 p-0.5 dark:bg-white/[0.06]"
      role="tablist"
      aria-label="Forma de ver el directorio"
    >
      {(
        [
          { key: "cards", label: "Tarjetas", icon: LayoutGrid },
          { key: "list", label: "Lista", icon: Rows3 },
        ] as const
      ).map((option) => {
        const active = view === option.key;
        return (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={option.label}
            title={option.label}
            onClick={() => onChange(option.key)}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.98]",
              active
                ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <option.icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function FilterPill({
  active,
  onClick,
  label,
  count,
  dotClass,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  dotClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ring-inset transition active:scale-[0.98] motion-reduce:transition-none",
        active
          ? "bg-stone-800 text-white ring-stone-800 shadow-sm dark:bg-[#F5F2ED] dark:text-stone-900 dark:ring-[#F5F2ED]"
          : "bg-white/95 text-stone-600 ring-stone-200/80 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.1] dark:hover:bg-[#34302B]"
      )}
    >
      {dotClass && (
        <span
          className={cx(
            "h-1.5 w-1.5 rounded-full",
            active ? "bg-white/80" : dotClass
          )}
        />
      )}
      {label}
      <span
        className={cx(
          "rounded-full px-1 text-[10px] font-bold tabular-nums",
          active
            ? "bg-white/20 text-white dark:bg-stone-900/10 dark:text-stone-900"
            : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-300"
        )}
      >
        {count}
      </span>
    </button>
  );
}
