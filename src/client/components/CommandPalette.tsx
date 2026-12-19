import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CornerDownLeft,
  Home,
  ListChecks,
  Map as MapIcon,
  Monitor,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sprout,
  Sun,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Contact, Task } from "../../shared/types";
import type { Route } from "../lib/routes";
import { api } from "../lib/api";
import { useTheme } from "../lib/theme";
import { cx } from "../lib/ui";
import { Avatar } from "./primitives";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: LucideIcon;
  leading?: ReactNode;
  keywords: string;
  run: () => void;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: Route) => void;
  onCreateContact: () => void;
  onOpenSecurity: () => void;
  onOpenImport: () => void;
}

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

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open) return null;
  return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
  onClose,
  onNavigate,
  onCreateContact,
  onOpenSecurity,
  onOpenImport,
}: CommandPaletteProps) {
  const { setPreference } = useTheme();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [contentReady, setContentReady] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    let cancelled = false;
    api
      .getContacts()
      .then((data) => {
        if (!cancelled) setContacts(data.contacts);
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      });
    api
      .getTasks()
      .then((data) => {
        if (!cancelled) setTasks(data.tasks);
      })
      .catch(() => {
        if (!cancelled) setTasks([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const items = useMemo<CommandItem[]>(() => {
    const go = (route: Route) => () => {
      onClose();
      onNavigate(route);
    };
    const actions: CommandItem[] = [
      {
        id: "nav-hoy",
        group: "Ir a",
        label: "Hoy",
        icon: Home,
        keywords: "hoy inicio panel dashboard",
        run: go({ name: "hoy" }),
      },
      {
        id: "nav-habitos",
        group: "Ir a",
        label: "Hábitos",
        hint: "El Jardín de Hábitos",
        icon: Sprout,
        keywords: "habitos rutinas jardin plantas diario racha recordatorio",
        run: go({ name: "habitos" }),
      },
      {
        id: "nav-directorio",
        group: "Ir a",
        label: "Directorio",
        icon: Users,
        keywords: "directorio contactos personas",
        run: go({ name: "directorio" }),
      },
      {
        id: "nav-tareas",
        group: "Ir a",
        label: "Tareas",
        icon: ListChecks,
        keywords: "tareas kanban tablero",
        run: go({ name: "tareas" }),
      },
      {
        id: "nav-mapa",
        group: "Ir a",
        label: "Mapa",
        icon: MapIcon,
        keywords: "mapa relaciones",
        run: go({ name: "mapa" }),
      },
      {
        id: "nav-finanzas",
        group: "Ir a",
        label: "Finanzas",
        icon: Wallet,
        keywords: "finanzas suscripciones gastos deudas dinero pagos",
        run: go({ name: "finanzas" }),
      },
      {
        id: "act-new-contact",
        group: "Acciones",
        label: "Nuevo contacto",
        icon: Plus,
        keywords: "nuevo crear contacto agregar anadir persona",
        run: () => {
          onClose();
          onCreateContact();
        },
      },
      {
        id: "act-security",
        group: "Acciones",
        label: "Seguridad y 2FA",
        hint: "Códigos, sesiones e historial",
        icon: ShieldCheck,
        keywords: "seguridad 2fa totp sesiones clave proteger",
        run: () => {
          onClose();
          onOpenSecurity();
        },
      },
      {
        id: "act-import",
        group: "Acciones",
        label: "Importar contactos o respaldo",
        hint: ".vcf, .csv o JSON de respaldo",
        icon: Upload,
        keywords: "importar restaurar vcf csv json backup contactos",
        run: () => {
          onClose();
          onOpenImport();
        },
      },
      {
        id: "theme-light",
        group: "Tema",
        label: "Tema claro",
        icon: Sun,
        keywords: "tema claro luz modo",
        run: () => {
          setPreference("light");
          onClose();
        },
      },
      {
        id: "theme-dark",
        group: "Tema",
        label: "Tema oscuro",
        icon: Moon,
        keywords: "tema oscuro noche modo dark",
        run: () => {
          setPreference("dark");
          onClose();
        },
      },
      {
        id: "theme-system",
        group: "Tema",
        label: "Tema del sistema",
        icon: Monitor,
        keywords: "tema sistema automatico modo",
        run: () => {
          setPreference("system");
          onClose();
        },
      },
    ];

    const contactItems: CommandItem[] = contacts.map((contact) => ({
      id: `contact-${contact.id}`,
      group: "Contactos",
      label: contact.name,
      hint: contact.nickname ? `“${contact.nickname}” · ${contact.circle}` : contact.circle,
      leading: (
        <Avatar
          name={contact.name}
          avatar={contact.avatar}
          circle={contact.circle}
          size="xs"
        />
      ),
      keywords: `${contact.name} ${contact.nickname ?? ""} ${contact.city ?? ""} ${contact.circle}`,
      run: go({ name: "persona", id: contact.id }),
    }));

    const taskItems: CommandItem[] = tasks.map((task) => ({
      id: `task-${task.id}`,
      group: "Tareas",
      label: task.title,
      hint: task.area,
      icon: ListChecks,
      keywords: `${task.title} ${task.description ?? ""} ${task.area}`,
      run: go({ name: "tareas" }),
    }));

    const needle = normalize(query.trim());
    if (!needle) {
      return [...actions, ...contactItems.slice(0, 5)];
    }
    const terms = needle.split(/\s+/);
    return [...actions, ...contactItems, ...taskItems]
      .filter((item) => {
        const haystack = normalize(`${item.label} ${item.keywords}`);
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, 30);
  }, [query, contacts, tasks, onClose, onNavigate, onCreateContact, setPreference]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function handleKey(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (items.length ? (index + 1) % items.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) =>
        items.length ? (index - 1 + items.length) % items.length : 0
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      items[active]?.run();
    }
  }

  let lastGroup = "";

  return (
    <dialog
      ref={dialogRef}
      aria-label="Búsqueda rápida"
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
      onKeyDown={handleKey}
      className="open:flex animate-slide-up mx-auto mb-auto mt-[10vh] sm:mt-[12vh] max-h-[72dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col overflow-hidden rounded-3xl bg-white/90 text-stone-900 shadow-2xl ring-1 ring-stone-200/70 backdrop-blur-2xl dark:bg-[#211F1C]/90 dark:text-[#F5F2ED] dark:ring-white/[0.08]"
    >
      {contentReady && (
        <>
          <div className="flex items-center gap-3 border-b border-stone-100 px-4 py-3 dark:border-white/[0.08]">
            <Search className="h-4 w-4 shrink-0 text-stone-400" />
            <input
              ref={inputRef}
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Busca personas, tareas o acciones…"
              aria-label="Buscar"
              className="min-w-0 flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-[#F5F2ED]"
            />
            <kbd className="hidden rounded-md border border-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-400 sm:block dark:border-white/[0.08]">
              Esc
            </kbd>
          </div>

          <div ref={listRef} role="listbox" className="overflow-y-auto p-2">
            {items.length === 0 && (
              <p className="px-3 py-8 text-center text-sm text-stone-500 dark:text-stone-400">
                Sin resultados para «{query}»
              </p>
            )}
            {items.map((item, index) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              const isActive = index === active;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    data-index={index}
                    onMouseMove={() => setActive(index)}
                    onClick={item.run}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition",
                      isActive
                        ? "bg-indigo-50 text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100"
                        : "text-stone-700 dark:text-stone-300"
                    )}
                  >
                    {item.leading ??
                      (item.icon && (
                        <item.icon className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                      ))}
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="hidden max-w-[40%] truncate text-xs text-stone-400 sm:block dark:text-stone-500">
                        {item.hint}
                      </span>
                    )}
                    {isActive && (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="hidden items-center gap-4 border-t border-stone-100 px-4 py-2 text-[11px] text-stone-400 sm:flex dark:border-white/[0.08] dark:text-stone-500">
            <span>↑↓ navegar</span>
            <span>↵ abrir</span>
            <span>Esc cerrar</span>
          </div>
        </>
      )}
    </dialog>
  );
}
