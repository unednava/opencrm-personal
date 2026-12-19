import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown, Search, UserX, X } from "lucide-react";
import { CIRCLES, type Circle } from "../../shared/types";
import { circleTheme, cx } from "../lib/ui";
import { Avatar } from "./primitives";

export interface ContactOption {
  id: string;
  name: string;
  nickname?: string | null;
  avatar?: string | null;
  circle: Circle;
  city?: string | null;
}

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function filterContactOptions<T extends ContactOption>(
  contacts: T[],
  query: string,
  circle: Circle | "Todos" = "Todos"
): T[] {
  const term = normalizeSearch(query);
  return contacts.filter((contact) => {
    if (circle !== "Todos" && contact.circle !== circle) return false;
    if (!term) return true;
    const haystack = normalizeSearch(
      [contact.name, contact.nickname, contact.circle, contact.city]
        .filter(Boolean)
        .join(" ")
    );
    return haystack.includes(term);
  });
}

export function ContactPicker({
  contacts,
  value,
  onChange,
  placeholder = "Buscar por nombre, apodo o ciudad…",
  emptyLabel = "Elige un contacto",
  allowClear = false,
  clearLabel = "Sin persona vinculada",
  loading = false,
  disabled = false,
  compact = false,
  ariaLabel = "Seleccionar contacto",
}: {
  contacts: ContactOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  allowClear?: boolean;
  clearLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState("");
  const [circleFilter, setCircleFilter] = useState<Circle | "Todos">("Todos");
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = useMemo(
    () => contacts.find((c) => c.id === value) ?? null,
    [contacts, value]
  );

  const availableCircles = useMemo(() => {
    const present = new Set(contacts.map((c) => c.circle));
    return CIRCLES.filter((circle) => present.has(circle));
  }, [contacts]);

  const showCirclePills = contacts.length > 6 && availableCircles.length > 1;

  const filtered = useMemo(
    () => filterContactOptions(contacts, query, circleFilter),
    [contacts, query, circleFilter]
  );

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setOpenUp(spaceBelow < 260 && spaceAbove > spaceBelow);
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, circleFilter]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function selectId(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
    setCircleFilter("Todos");
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target) selectId(target.id);
    }
  }

  const isDisabled = disabled || loading;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          disabled={isDisabled}
          onClick={() => setOpen((prev) => !prev)}
          className={cx(
            "flex w-full min-w-0 items-center gap-2 rounded-xl border border-stone-200 bg-white text-left text-stone-800 transition outline-none hover:border-stone-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100/80 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-[#F5F2ED] dark:hover:border-white/[0.18] dark:focus:border-indigo-400 dark:focus:ring-indigo-500/20",
            compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"
          )}
        >
          {selected ? (
            <>
              <Avatar
                name={selected.name}
                avatar={selected.avatar ?? null}
                circle={selected.circle}
                size="xs"
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {selected.name}
                {selected.nickname ? (
                  <span className="ml-1 font-normal text-stone-400 dark:text-stone-500">
                    ({selected.nickname})
                  </span>
                ) : null}
              </span>
              <span
                className={cx(
                  "hidden shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset sm:inline-flex",
                  circleTheme[selected.circle].badge
                )}
              >
                {selected.circle}
              </span>
            </>
          ) : (
            <>
              <Search className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
              <span className="min-w-0 flex-1 truncate text-stone-400 dark:text-stone-500">
                {loading ? "Cargando contactos…" : emptyLabel}
              </span>
            </>
          )}
          <ChevronDown
            className={cx(
              "h-4 w-4 shrink-0 text-stone-400 transition-transform dark:text-stone-500",
              open && "rotate-180"
            )}
          />
        </button>

        {allowClear && selected && !isDisabled && (
          <button
            type="button"
            onClick={() => selectId("")}
            aria-label="Quitar contacto seleccionado"
            title="Quitar contacto"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-400 transition hover:bg-stone-50 hover:text-stone-700 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-400 dark:hover:bg-[#34302B] dark:hover:text-stone-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={cx(
            "absolute left-0 right-0 z-50 overflow-hidden rounded-2xl border border-stone-200/90 bg-white/95 shadow-xl backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#24211D]/95",
            openUp ? "bottom-full mb-1.5" : "mt-1.5"
          )}
        >
          <div className="border-b border-stone-200/70 p-2 dark:border-white/[0.08]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={placeholder}
                aria-label="Filtrar contactos"
                className="w-full rounded-xl border border-stone-200/80 bg-stone-50/80 py-1.5 pl-8 pr-7 text-xs text-stone-800 placeholder:text-stone-400 outline-none focus:border-indigo-400 focus:bg-white dark:border-white/[0.08] dark:bg-[#1C1A17] dark:text-[#F5F2ED] dark:placeholder:text-stone-500 dark:focus:border-indigo-400 dark:focus:bg-[#1C1A17]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {showCirclePills && (
              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setCircleFilter("Todos")}
                  className={cx(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold transition",
                    circleFilter === "Todos"
                      ? "bg-indigo-600 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200/70 dark:bg-white/[0.07] dark:text-stone-300 dark:hover:bg-white/[0.12]"
                  )}
                >
                  Todos ({contacts.length})
                </button>
                {availableCircles.map((circle) => (
                  <button
                    key={circle}
                    type="button"
                    onClick={() => setCircleFilter(circle)}
                    className={cx(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold transition",
                      circleFilter === circle
                        ? "bg-indigo-600 text-white"
                        : "bg-stone-100 text-stone-600 hover:bg-stone-200/70 dark:bg-white/[0.07] dark:text-stone-300 dark:hover:bg-white/[0.12]"
                    )}
                  >
                    {circle}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-56 overflow-y-auto p-1.5"
          >
            {allowClear && !query.trim() && circleFilter === "Todos" && (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={value === ""}
                  onClick={() => selectId("")}
                  className={cx(
                    "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition",
                    value === ""
                      ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "text-stone-500 hover:bg-stone-50 dark:text-stone-400 dark:hover:bg-white/[0.05]"
                  )}
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-400 dark:bg-white/[0.08] dark:text-stone-500">
                    <UserX className="h-3.5 w-3.5" />
                  </span>
                  <span className="flex-1 truncate">{clearLabel}</span>
                  {value === "" && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              </li>
            )}

            {filtered.length === 0 ? (
              <li className="px-3 py-5 text-center text-xs text-stone-400 dark:text-stone-500">
                Sin coincidencias para «{query.trim() || circleFilter}».
              </li>
            ) : (
              filtered.map((contact, idx) => {
                const isSelected = contact.id === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <li key={contact.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectId(contact.id)}
                      className={cx(
                        "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition",
                        isSelected
                          ? "bg-indigo-50/90 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200"
                          : isHighlighted
                            ? "bg-stone-100/90 text-stone-900 dark:bg-white/[0.08] dark:text-[#F5F2ED]"
                            : "text-stone-700 hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-white/[0.05]"
                      )}
                    >
                      <Avatar
                        name={contact.name}
                        avatar={contact.avatar ?? null}
                        circle={contact.circle}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">
                          {contact.name}
                        </span>
                        {(contact.nickname || contact.city) && (
                          <span className="block truncate text-[10px] text-stone-400 dark:text-stone-500">
                            {[
                              contact.nickname ? `«${contact.nickname}»` : null,
                              contact.city,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </span>
                      <span
                        className={cx(
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                          circleTheme[contact.circle].badge
                        )}
                      >
                        {contact.circle}
                      </span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          {contacts.length > 8 && (
            <div className="border-t border-stone-200/70 bg-stone-50/70 px-3 py-1.5 text-[10px] text-stone-400 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-stone-500">
              {filtered.length} de {contacts.length} contactos
            </div>
          )}
        </div>
      )}
    </div>
  );
}
