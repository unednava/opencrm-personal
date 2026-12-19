import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Gift as GiftIcon,
  Heart,
  Lightbulb,
  LoaderCircle,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  Ribbon,
  Search,
  ShoppingCart,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import type {
  ContactDetail,
  Gift,
  GiftStage,
  Preference,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  daysUntilBirthday,
  loadContactGiftBudget,
  partitionGifts,
  resolveGiftStage,
  safeStoreHref,
  saveContactGiftBudget,
  storeDisplayLabel,
} from "../lib/giftStore";
import { formatDateShort, formatPrice, todayISO } from "../lib/format";
import { btnPrimary, cx } from "../lib/ui";
import { DeleteButton } from "../components/primitives";
import { GiftFormModal } from "./gifts/GiftFormModal";
import { GiftReviewPanel } from "./gifts/GiftReviewPanel";
import {
  firstName,
  OCCASIONS,
  QUICK_OCCASIONS,
  STAGE_LABEL,
  STAGE_STATUS,
} from "./gifts/giftMeta";
import { useToast } from "../lib/toast";

/* ---------- Metadatos de la tienda ---------- */

type StoreTab = "store" | "delivered" | "received";

const STAGE_PILL: Record<GiftStage, string> = {
  wishlist:
    "bg-stone-100 text-stone-600 ring-stone-200 dark:bg-white/[0.07] dark:text-stone-300 dark:ring-white/[0.08]",
  cart: "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30",
  purchased:
    "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
  wrapped:
    "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
  delivered:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
};

const TRACK_STEPS: { key: GiftStage; label: string; emoji: string }[] = [
  { key: "cart", label: "Carrito", emoji: "" },
  { key: "purchased", label: "Comprado", emoji: "" },
  { key: "wrapped", label: "Envuelto", emoji: "🎀" },
  { key: "delivered", label: "Entregado", emoji: "🎉" },
];

const CATEGORY_EMOJI: Record<string, string> = {
  "Comida y café": "🍽️",
  "Entretenimiento y libros": "🎬",
  Música: "🎵",
  "Planes y lugares": "✈️",
  "Estilo y tallas": "👕",
  "Pequeños detalles": "✨",
};

const SURFACE =
  "rounded-2xl border border-stone-200/75 bg-white/95 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_28px_-16px_rgba(68,44,20,0.14)] dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none";

const MICRO_BTN =
  "inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-semibold transition active:scale-[0.98] motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200 dark:focus-visible:ring-indigo-400/30 disabled:cursor-not-allowed disabled:opacity-50";

const MASK = "blur-[3px] select-none";

function money(value: number | null | undefined): string {
  return formatPrice(value ?? null) ?? "$0";
}

function sumPrices(list: Gift[]): number {
  return list.reduce((total, gift) => total + (gift.price ?? 0), 0);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function occasionEmoji(occasion: string | null | undefined): string {
  const found = OCCASIONS.find((item) => item.label === occasion?.trim());
  return found?.emoji ?? "🎁";
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function giftMatches(gift: Gift, term: string): boolean {
  if (!term) return true;
  const haystack = [
    gift.item,
    gift.occasion,
    gift.notes,
    gift.store_name,
    storeDisplayLabel(null, gift.store_url),
    gift.reaction_note,
    gift.contact_name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return fold(haystack).includes(term);
}

/* ---------- Piezas visuales ---------- */

function StagePill({ stage }: { stage: GiftStage }) {
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] ring-1 ring-inset",
        STAGE_PILL[stage]
      )}
    >
      {stage === "wrapped" && <span aria-hidden="true">🎀</span>}
      {STAGE_LABEL[stage]}
    </span>
  );
}

function GiftGlyph({
  occasion,
  size = "md",
}: {
  occasion: string | null | undefined;
  size?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-rose-50 to-amber-50 text-[15px] ring-1 ring-inset ring-rose-100/80 dark:from-rose-500/15 dark:to-amber-500/10 dark:ring-white/[0.06]",
        size === "sm" ? "h-7 w-7 text-[13px]" : "h-9 w-9"
      )}
    >
      {occasionEmoji(occasion)}
    </span>
  );
}

function StoreLine({ gift, masked }: { gift: Gift; masked: boolean }) {
  const label = storeDisplayLabel(gift.store_name, gift.store_url);
  const href = safeStoreHref(gift.store_url);
  if (!label) return null;
  return (
    <span
      className={cx(
        "inline-flex min-w-0 max-w-full items-center text-[11px] font-semibold text-stone-500 dark:text-stone-400",
        masked && MASK
      )}
    >
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          title={`Abrir ${label} en una pestaña nueva`}
          className="inline-flex min-w-0 items-center gap-0.5 text-indigo-600 transition hover:text-indigo-700 hover:underline motion-reduce:transition-none dark:text-indigo-300 dark:hover:text-indigo-200"
        >
          <span className="truncate">{label}</span>
          <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      ) : (
        <span className="truncate">{label}</span>
      )}
    </span>
  );
}

function OwnerChip({
  gift,
  onOpenContact,
  show,
}: {
  gift: Gift;
  onOpenContact?: (id: string) => void;
  show: boolean;
}) {
  if (!show || !gift.contact_name) return null;
  const person = firstName(gift.contact_name);
  const label = gift.direction === "received" ? `De ${person}` : `Para ${person}`;
  const cls =
    "inline-flex max-w-[9rem] items-center gap-0.5 truncate rounded-full bg-stone-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.04em] text-stone-500 dark:bg-white/[0.07] dark:text-stone-300";
  if (!onOpenContact) return <span className={cls}>{label}</span>;
  return (
    <button
      type="button"
      onClick={() => onOpenContact(gift.contact_id)}
      aria-label={`Abrir la ficha de ${person}`}
      className={cx(
        cls,
        "transition hover:bg-indigo-50 hover:text-indigo-700 motion-reduce:transition-none dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
      )}
    >
      {label}
    </button>
  );
}

function TrackBar({ stage }: { stage: GiftStage }) {
  const current = TRACK_STEPS.findIndex((step) => step.key === stage);
  return (
    <div className="mt-2 flex items-start gap-1">
      {TRACK_STEPS.map((step, index) => {
        const done = index <= current;
        return (
          <div key={step.key} className="min-w-0 flex-1">
            <span
              className={cx(
                "block h-[3px] rounded-full transition-colors motion-reduce:transition-none",
                done
                  ? "bg-sky-500 dark:bg-sky-400"
                  : "bg-stone-200 dark:bg-white/[0.1]"
              )}
            />
            <span
              className={cx(
                "mt-1 block truncate text-[9.5px] font-semibold",
                done
                  ? "text-sky-700 dark:text-sky-300"
                  : "text-stone-400 dark:text-stone-500"
              )}
            >
              {step.label}
              {step.emoji && <span aria-hidden="true"> {step.emoji}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Vista: Tienda de regalos ---------- */

export function ContactGiftsView({
  contact,
  onRefresh,
  onOpenContact,
  onOpenAlbum,
}: {
  contact: ContactDetail;
  onRefresh: () => void;
  onOpenContact?: (id: string) => void;
  onOpenAlbum?: () => void;
}) {
  const toast = useToast();
  const isMe = Boolean(contact.is_me);
  const name = firstName(contact.name);

  const [tab, setTab] = useState<StoreTab>("store");
  const [query, setQuery] = useState("");
  const [incognito, setIncognito] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ gift: Gift | null } | null>(null);

  // Captura rápida
  const ideaInputRef = useRef<HTMLInputElement | null>(null);
  const [idea, setIdea] = useState("");
  const [ideaPrice, setIdeaPrice] = useState("");
  const [ideaOccasion, setIdeaOccasion] = useState("");
  const [savingIdea, setSavingIdea] = useState(false);

  // Presupuesto del carrito (por contacto)
  const [budget, setBudget] = useState(() => loadContactGiftBudget(contact.id));
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");

  useEffect(() => {
    setBudget(loadContactGiftBudget(contact.id));
    setEditingBudget(false);
  }, [contact.id]);

  /* ----- Buckets ----- */
  const parts = useMemo(() => {
    const base = partitionGifts(contact.gifts);
    if (!isMe) return base;
    // En «Mi perfil» tus propios deseos se guardan como recibidos en wishlist:
    // los devolvemos a la tienda para no ensuciar la vitrina de regalos recibidos.
    const ownWishes = base.received.filter(
      (gift) => resolveGiftStage(gift) === "wishlist"
    );
    if (ownWishes.length === 0) return base;
    const wishIds = new Set(ownWishes.map((gift) => gift.id));
    const received = base.received.filter((gift) => !wishIds.has(gift.id));
    return {
      ...base,
      wishlist: [...base.wishlist, ...ownWishes],
      received,
      receivedTotal: sumPrices(received),
    };
  }, [contact.gifts, isMe]);

  const cartSubtotal = sumPrices(parts.cart);
  const givenTotal = sumPrices([...parts.tracking, ...parts.delivered]);
  const receivedTotal = sumPrices(parts.received);
  const storeCount =
    parts.wishlist.length + parts.cart.length + parts.tracking.length;

  const term = fold(query.trim());
  const wishlistVisible = parts.wishlist.filter((gift) => giftMatches(gift, term));
  const cartVisible = parts.cart.filter((gift) => giftMatches(gift, term));
  const trackingVisible = parts.tracking.filter((gift) =>
    giftMatches(gift, term)
  );
  const deliveredVisible = parts.delivered.filter((gift) =>
    giftMatches(gift, term)
  );
  const receivedVisible = parts.received.filter((gift) =>
    giftMatches(gift, term)
  );

  /* ----- Cumpleaños y pistas ----- */
  const daysToBirthday = isMe ? null : daysUntilBirthday(contact.birthday);
  const birthdayShort = useMemo(() => {
    if (daysToBirthday === null) return null;
    const target = new Date();
    target.setDate(target.getDate() + daysToBirthday);
    return new Intl.DateTimeFormat("es-MX", {
      day: "numeric",
      month: "short",
    }).format(target);
  }, [daysToBirthday]);
  const birthdayLabel =
    daysToBirthday === null
      ? null
      : daysToBirthday === 0
        ? "¡Cumpleaños hoy!"
        : daysToBirthday === 1
          ? "Cumpleaños mañana"
          : `Cumpleaños en ${daysToBirthday} días`;

  const hints = useMemo(() => {
    const seen = new Set<string>();
    const list: Preference[] = [];
    for (const pref of contact.preferences ?? []) {
      const value = pref.value?.trim();
      if (!value) continue;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(pref);
      if (list.length >= 5) break;
    }
    return list;
  }, [contact.preferences]);

  function applyHint(pref: Preference) {
    setTab("store");
    setIdea(pref.value.slice(0, 140));
    window.requestAnimationFrame(() => {
      const input = ideaInputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      input.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    });
  }

  /* ----- Acciones ----- */
  async function setStage(gift: Gift, stage: GiftStage, message: string) {
    if (resolveGiftStage(gift) === stage) return;
    setBusyId(gift.id);
    setError(null);
    try {
      await api.updateGift(gift.id, {
        stage,
        status: STAGE_STATUS[stage],
        ...(stage === "delivered" ? { date: todayISO() } : {}),
      });
      toast.success(message);
      onRefresh();
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "No se pudo mover el producto";
      setError(text);
      toast.error(text);
    } finally {
      setBusyId(null);
    }
  }

  async function saveQuickIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = idea.trim();
    if (!trimmed || savingIdea) return;
    const numericPrice = Number(ideaPrice);
    setSavingIdea(true);
    setError(null);
    try {
      await api.addGift(contact.id, {
        direction: isMe ? "received" : "given",
        item: trimmed,
        stage: "wishlist",
        status: "idea",
        occasion: ideaOccasion || null,
        price:
          ideaPrice.trim() !== "" && Number.isFinite(numericPrice)
            ? numericPrice
            : null,
      });
      setIdea("");
      setIdeaPrice("");
      setIdeaOccasion("");
      toast.success("Idea guardada en la lista de deseos");
      onRefresh();
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "No se pudo guardar la idea";
      setError(text);
      toast.error(text);
    } finally {
      setSavingIdea(false);
    }
  }

  async function removeGift(gift: Gift) {
    setError(null);
    try {
      await api.deleteGift(gift.id);
      toast.success("Producto eliminado");
      onRefresh();
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "No se pudo eliminar el producto";
      setError(text);
      toast.error(text);
    }
  }

  async function rateGift(gift: Gift, rating: number) {
    setBusyId(gift.id);
    try {
      await api.updateGift(gift.id, { reaction_rating: rating });
      toast.success(`Reacción guardada: ${rating} de 5 ⭐`);
      onRefresh();
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "No se pudo guardar la reseña";
      setError(text);
      toast.error(text);
    } finally {
      setBusyId(null);
    }
  }

  async function saveReactionNote(gift: Gift, value: string): Promise<boolean> {
    try {
      await api.updateGift(gift.id, { reaction_note: value || null });
      toast.success(value ? "Nota de reacción guardada" : "Nota borrada");
      onRefresh();
      return true;
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "No se pudo guardar la nota";
      setError(text);
      toast.error(text);
      return false;
    }
  }

  function commitBudget() {
    const value = Number(budgetDraft.replace(",", "."));
    if (Number.isFinite(value) && value > 0) {
      setBudget(value);
      saveContactGiftBudget(contact.id, value);
    }
    setEditingBudget(false);
  }

  const budgetPercent =
    budget > 0 ? Math.round((cartSubtotal / budget) * 100) : 0;
  const cartTitle = `Carrito · ${
    parts.cart.find((gift) => gift.occasion?.trim())?.occasion ?? "Próxima ocasión"
  }`;

  const bannerSubtitle = (() => {
    const bits: string[] = [];
    if (parts.cart.length > 0) {
      bits.push(
        `Tienes ${plural(parts.cart.length, "artículo", "artículos")} en tu carrito (${money(cartSubtotal)})`
      );
    }
    if (parts.tracking.length > 0) {
      bits.push(
        `${plural(parts.tracking.length, "paquete", "paquetes")} en preparación`
      );
    }
    if (bits.length > 0) return bits.join(" · ");
    if (parts.wishlist.length > 0) {
      return `${plural(parts.wishlist.length, "idea guardada", "ideas guardadas")} esperando en la lista de deseos`;
    }
    return "Guarda una idea y empieza a construir la sorpresa";
  })();

  const TABS: { key: StoreTab; label: string; emoji: string; count: number }[] = [
    { key: "store", label: "Tienda y Wishlist", emoji: "🛍️", count: storeCount },
    {
      key: "delivered",
      label: "Pedidos entregados",
      emoji: "📦",
      count: parts.delivered.length,
    },
    { key: "received", label: "Recibidos", emoji: "💌", count: parts.received.length },
  ];

  /* ----- Render ----- */

  return (
    <div className="space-y-3">
      {/* Banner de la tienda */}
      <section className="relative overflow-hidden rounded-3xl border border-stone-200/80 bg-gradient-to-br from-rose-50/90 via-white to-amber-50/70 p-3.5 shadow-[0_1px_2px_rgba(68,44,20,0.04),0_14px_34px_-22px_rgba(120,53,15,0.5)] dark:border-white/[0.08] dark:from-[#2C2029] dark:via-[#251F24] dark:to-[#211F1C] dark:shadow-none sm:p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-rose-300/20 blur-2xl dark:bg-rose-500/10"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 via-rose-500 to-amber-500 text-white shadow-sm shadow-rose-900/20">
              <Store className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-[15px] font-bold tracking-[-0.01em] text-stone-900 dark:text-[#F5F2ED] sm:text-[17px]">
                  {isMe
                    ? "Tu vitrina global de regalos"
                    : `Tienda de regalos para ${name}`}
                </h2>
                {birthdayLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/30">
                    <span aria-hidden="true">🎂</span>
                    {birthdayLabel}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                {bannerSubtitle}
              </p>
            </div>
          </div>

          <div className="flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => setIncognito((value) => !value)}
              aria-pressed={incognito}
              title="Difumina los regalos activos por si alguien está mirando"
              className={cx(
                MICRO_BTN,
                "border-stone-200/90 bg-white/80 text-stone-600 backdrop-blur hover:bg-white dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]",
                incognito && "border-amber-300 text-amber-800 dark:border-amber-400/40 dark:text-amber-200"
              )}
            >
              {incognito ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {incognito ? "Mostrar sorpresas" : "Ocultar sorpresas"}
            </button>
            <button
              type="button"
              onClick={() => setModal({ gift: null })}
              className={cx(btnPrimary, "px-3 py-2 text-[12.5px]")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Guardar producto / idea
            </button>
          </div>
        </div>

        {/* Pistas del álbum */}
        {!isMe && hints.length > 0 && (
          <div className="relative mt-3 flex flex-wrap items-center gap-1.5 border-t border-stone-200/70 pt-2.5 dark:border-white/[0.06]">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-amber-700 dark:text-amber-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Pistas de su álbum
            </span>
            {hints.map((pref) => (
              <button
                key={pref.id}
                type="button"
                onClick={() => applyHint(pref)}
                title={`Usar «${pref.value}» como idea de regalo`}
                className="inline-flex max-w-[13rem] items-center gap-1 truncate rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-stone-600 ring-1 ring-inset ring-stone-200 transition hover:bg-white hover:text-indigo-700 hover:ring-indigo-200 active:scale-[0.98] motion-reduce:transition-none dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.08] dark:hover:bg-white/[0.1] dark:hover:text-indigo-200"
              >
                <span aria-hidden="true">
                  {CATEGORY_EMOJI[pref.category] ?? "🎁"}
                </span>
                <span className="truncate">{pref.value}</span>
              </button>
            ))}
            {onOpenAlbum && (
              <button
                type="button"
                onClick={onOpenAlbum}
                className="ml-auto inline-flex items-center gap-1 text-[10.5px] font-semibold text-indigo-600 transition hover:text-indigo-700 motion-reduce:transition-none dark:text-indigo-300 dark:hover:text-indigo-200"
              >
                Ver álbum completo
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
        >
          {error}
        </p>
      )}

      {/* Sub-pestañas + buscador */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Secciones de la tienda de regalos"
          className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1"
        >
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.key)}
                className={cx(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold transition active:scale-[0.98] motion-reduce:transition-none",
                  active
                    ? "border-indigo-300 bg-indigo-600 text-white shadow-sm dark:border-indigo-400/40 dark:bg-indigo-500"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-300 dark:hover:bg-[#2A2723]"
                )}
              >
                <span aria-hidden="true">{item.emoji}</span>
                {item.label}
                <span
                  className={cx(
                    "tabular-nums",
                    active
                      ? "text-white/75"
                      : "text-stone-400 dark:text-stone-500"
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full min-w-0 sm:max-w-[15rem]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-stone-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Buscar producto, tienda u ocasión"
            placeholder="Buscar producto, tienda u ocasión…"
            className="h-9 w-full rounded-full border border-stone-200 bg-white pl-7 pr-7 text-base font-medium text-stone-700 shadow-sm outline-none transition placeholder:font-normal placeholder:text-stone-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 motion-reduce:transition-none sm:text-sm dark:border-white/[0.08] dark:bg-[#211F1C] dark:text-stone-200 dark:placeholder:text-stone-500 dark:focus:border-indigo-400/60 dark:focus:ring-indigo-400/20 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpiar la búsqueda"
              className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 motion-reduce:transition-none dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-300"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* ---------- Tienda y Wishlist ---------- */}
      {tab === "store" && (
        <div className="grid items-start gap-3 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-8">
            {/* Captura rápida */}
            <form
              onSubmit={saveQuickIdea}
              className={cx(
                SURFACE,
                "flex flex-col gap-1.5 p-1.5 sm:flex-row sm:items-center"
              )}
            >
              <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1.5">
                <Lightbulb
                  className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-300"
                  aria-hidden="true"
                />
                <input
                  ref={ideaInputRef}
                  value={idea}
                  onChange={(event) => setIdea(event.target.value)}
                  placeholder={
                    isMe
                      ? "Anota una idea para tu lista de deseos…"
                      : `Anota una idea rápida de regalo para ${name}…`
                  }
                  aria-label={isMe ? "Nueva idea para mi lista" : "Idea rápida de regalo"}
                  maxLength={140}
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-base text-stone-800 outline-none placeholder:text-stone-400 sm:text-[13px] dark:text-stone-100 dark:placeholder:text-stone-500"
                />
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                <div className="relative w-[5.5rem] shrink-0">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11.5px] font-semibold text-stone-400 dark:text-stone-500"
                  >
                    $
                  </span>
                  <input
                    value={ideaPrice}
                    onChange={(event) => setIdeaPrice(event.target.value)}
                    inputMode="decimal"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Precio"
                    aria-label="Precio estimado de la idea"
                    className="h-8 w-full rounded-xl border border-stone-200 bg-white pl-5 pr-1.5 text-base tabular-nums text-stone-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 motion-reduce:transition-none sm:text-[12px] dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:focus:border-indigo-400/60 dark:focus:ring-indigo-400/20"
                  />
                </div>
                <div className="relative min-w-0 flex-1 sm:flex-none">
                  <select
                    value={ideaOccasion}
                    onChange={(event) => setIdeaOccasion(event.target.value)}
                    aria-label="Ocasión de la idea"
                    className="h-8 w-full appearance-none rounded-xl border border-stone-200 bg-white pl-2 pr-6 text-base font-medium text-stone-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 motion-reduce:transition-none sm:text-[12px] dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:focus:border-indigo-400/60 dark:focus:ring-indigo-400/20"
                  >
                    <option value="">Ocasión</option>
                    {QUICK_OCCASIONS.map((option) => (
                      <option key={option.label} value={option.label}>
                        {option.emoji} {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-stone-500"
                    aria-hidden="true"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!idea.trim() || savingIdea}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  {savingIdea ? (
                    <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  )}
                  Wishlist
                </button>
              </div>
            </form>

            {/* En preparación */}
            {trackingVisible.length > 0 && (
              <section className={cx(SURFACE, "p-2.5 sm:p-3")}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
                    <Package
                      className="h-3.5 w-3.5 text-sky-500 dark:text-sky-300"
                      aria-hidden="true"
                    />
                    En preparación (seguimiento de entrega)
                  </h3>
                  <span className="shrink-0 text-[10.5px] font-semibold text-stone-400 dark:text-stone-500">
                    {plural(trackingVisible.length, "activo", "activos")}
                  </span>
                </div>

                <div className="space-y-2">
                  {trackingVisible.map((gift) => {
                    const stage = resolveGiftStage(gift);
                    const busy = busyId === gift.id;
                    return (
                      <article
                        key={gift.id}
                        className="rounded-xl border border-stone-200/80 bg-stone-50/50 p-2.5 transition motion-reduce:transition-none dark:border-white/[0.07] dark:bg-white/[0.025]"
                      >
                        <div className="flex flex-wrap items-start gap-2">
                          <GiftGlyph occasion={gift.occasion} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p
                                className={cx(
                                  "min-w-0 break-words text-[12.5px] font-bold leading-snug text-stone-800 dark:text-stone-100",
                                  incognito && MASK
                                )}
                              >
                                {gift.item}
                              </p>
                              <StagePill stage={stage} />
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                              {gift.occasion && <span>{gift.occasion}</span>}
                              <StoreLine gift={gift} masked={incognito} />
                              <span className={cx("tabular-nums", incognito && MASK)}>
                                {gift.price != null ? money(gift.price) : "Sin precio"}
                              </span>
                              <OwnerChip
                                gift={gift}
                                onOpenContact={onOpenContact}
                                show={isMe}
                              />
                            </p>
                          </div>
                          <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1 sm:w-auto">
                            {stage === "purchased" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void setStage(gift, "wrapped", "¡Con lazo puesto! 🎀")
                                }
                                className={cx(
                                  MICRO_BTN,
                                  "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                                )}
                              >
                                <Ribbon className="h-3.5 w-3.5" aria-hidden="true" />
                                Envolver
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void setStage(gift, "delivered", "¡Entregado! 🎉")
                              }
                              className={cx(
                                MICRO_BTN,
                                "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
                              )}
                            >
                              {busy ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Entregado
                            </button>
                          </div>
                        </div>
                        <TrackBar stage={stage} />
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Wishlist */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
                  <Heart className="h-3.5 w-3.5 text-rose-500 dark:text-rose-300" aria-hidden="true" />
                  Lista de deseos (wishlist)
                </h3>
                <span className="shrink-0 text-[10.5px] font-semibold text-stone-400 dark:text-stone-500">
                  {plural(wishlistVisible.length, "idea guardada", "ideas guardadas")}
                </span>
              </div>

              {wishlistVisible.length === 0 ? (
                <div
                  className={cx(
                    SURFACE,
                    "flex flex-col items-center px-4 py-8 text-center"
                  )}
                >
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-50 text-rose-400 dark:bg-rose-500/15 dark:text-rose-300">
                    <Heart className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-2 text-[12.5px] font-bold text-stone-700 dark:text-stone-200">
                    {term
                      ? "Sin resultados en la lista de deseos"
                      : "Aún no hay ideas guardadas"}
                  </p>
                  <p className="mt-0.5 max-w-[26rem] text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                    {term
                      ? "Prueba con otro nombre, tienda u ocasión."
                      : `Usa la barra de arriba o las pistas de su álbum para guardar la primera idea para ${isMe ? "ti" : name}.`}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {wishlistVisible.map((gift) => {
                    const busy = busyId === gift.id;
                    return (
                      <article
                        key={gift.id}
                        className={cx(SURFACE, "group flex flex-col p-2.5")}
                      >
                        <div className="flex items-start gap-2">
                          <GiftGlyph occasion={gift.occasion} />
                          <div className="min-w-0 flex-1">
                            <p
                              className={cx(
                                "line-clamp-2 text-[12.5px] font-bold leading-snug text-stone-800 dark:text-stone-100",
                                incognito && MASK
                              )}
                            >
                              {gift.item}
                            </p>
                            <p
                              className={cx(
                                "mt-0.5 line-clamp-1 text-[10.5px] text-stone-500 dark:text-stone-400",
                                incognito && MASK
                              )}
                            >
                              {gift.notes ||
                                (gift.occasion
                                  ? `Idea para ${gift.occasion.toLowerCase()}`
                                  : "Sin nota todavía")}
                            </p>
                            {isMe && gift.contact_name && (
                              <span className="mt-1 inline-flex">
                                <OwnerChip
                                  gift={gift}
                                  onOpenContact={onOpenContact}
                                  show={isMe}
                                />
                              </span>
                            )}
                          </div>
                          {gift.occasion && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.04em] text-stone-500 dark:bg-white/[0.07] dark:text-stone-300">
                              <span aria-hidden="true">{occasionEmoji(gift.occasion)}</span>
                              <span className="max-w-[6.5rem] truncate">
                                {gift.occasion}
                              </span>
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex items-end justify-between gap-2">
                          <span
                            className={cx(
                              "text-[13px] font-bold tabular-nums text-stone-800 dark:text-stone-100",
                              incognito && MASK
                            )}
                          >
                            {gift.price != null ? money(gift.price) : "Sin precio"}
                          </span>
                          <StoreLine gift={gift} masked={incognito} />
                        </div>

                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void setStage(gift, "cart", "Añadido al carrito 🛒")
                            }
                            className={cx(
                              MICRO_BTN,
                              "flex-1 border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-200 dark:hover:bg-[#34302B]"
                            )}
                          >
                            <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                            Al carrito
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void setStage(gift, "purchased", "Comprado: a prepararlo 📦")
                            }
                            className={cx(
                              MICRO_BTN,
                              "flex-1 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
                            )}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Ya lo compré
                          </button>
                        </div>

                        <div className="mt-1 flex items-center justify-end gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 motion-reduce:transition-none">
                          <button
                            type="button"
                            onClick={() => setModal({ gift })}
                            aria-label={`Editar ${gift.item}`}
                            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 motion-reduce:transition-none dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <DeleteButton
                            label={`Eliminar ${gift.item}`}
                            onDelete={() => removeGift(gift)}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Columna derecha: carrito + totales */}
          <div className="min-w-0 space-y-3 lg:col-span-4">
            <section className={cx(SURFACE, "overflow-hidden")}>
              <div className="flex items-center gap-2 border-b border-stone-200/70 px-3 py-2.5 dark:border-white/[0.06]">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[12px] font-bold text-stone-800 dark:text-stone-100">
                    {cartTitle}
                  </h3>
                  {birthdayLabel && (
                    <p className="truncate text-[10px] font-medium text-amber-700 dark:text-amber-300">
                      {birthdayShort ? `Meta: ${birthdayShort} · ` : ""}
                      {birthdayLabel}
                    </p>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-stone-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-stone-500 dark:bg-white/[0.07] dark:text-stone-300">
                  {parts.cart.length} art.
                </span>
              </div>

              {cartVisible.length === 0 ? (
                <p className="px-3 py-4 text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                  {term
                    ? "Ningún artículo del carrito coincide con la búsqueda."
                    : "Tu carrito está vacío. Añade algo desde la lista de deseos con «Al carrito»."}
                </p>
              ) : (
                <ul className="divide-y divide-stone-200/70 dark:divide-white/[0.06]">
                  {cartVisible.map((gift) => (
                    <li key={gift.id} className="flex items-start gap-2 px-3 py-2">
                      <GiftGlyph occasion={gift.occasion} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p
                          className={cx(
                            "line-clamp-2 text-[11.5px] font-bold leading-snug text-stone-800 dark:text-stone-100",
                            incognito && MASK
                          )}
                        >
                          {gift.item}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-stone-500 dark:text-stone-400">
                          <StoreLine gift={gift} masked={incognito} />
                          <span className={cx("tabular-nums font-semibold", incognito && MASK)}>
                            {gift.price != null ? money(gift.price) : "Sin precio"}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void setStage(
                            gift,
                            "wishlist",
                            "Devuelto a la lista de deseos"
                          )
                        }
                        aria-label={`Devolver ${gift.item} a la lista de deseos`}
                        title="Devolver a la wishlist"
                        className="shrink-0 rounded-lg p-1 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 motion-reduce:transition-none dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-1.5 border-t border-stone-200/70 px-3 py-2.5 dark:border-white/[0.06]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                    Subtotal estimado
                  </span>
                  <span
                    className={cx(
                      "text-[13px] font-bold tabular-nums text-stone-900 dark:text-stone-100",
                      incognito && MASK
                    )}
                  >
                    {money(cartSubtotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-stone-500 dark:text-stone-400">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    Presupuesto sugerido
                    {editingBudget ? (
                      <span className="inline-flex items-center gap-0.5">
                        <span aria-hidden="true">$</span>
                        <input
                          value={budgetDraft}
                          autoFocus
                          inputMode="decimal"
                          onChange={(event) => setBudgetDraft(event.target.value)}
                          onBlur={commitBudget}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitBudget();
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setEditingBudget(false);
                            }
                          }}
                          aria-label="Presupuesto sugerido"
                          className="w-14 rounded-md border border-indigo-300 bg-white px-1 py-0.5 text-base tabular-nums text-stone-800 outline-none sm:text-[11px] dark:border-indigo-400/50 dark:bg-[#2A2723] dark:text-stone-100"
                        />
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setBudgetDraft(String(budget));
                          setEditingBudget(true);
                        }}
                        aria-label="Editar el presupuesto sugerido"
                        className="inline-flex items-center gap-0.5 underline decoration-stone-300 decoration-dotted underline-offset-2 transition hover:text-stone-700 motion-reduce:transition-none dark:decoration-stone-600 dark:hover:text-stone-200"
                      >
                        ({money(budget)})
                      </button>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums">{budgetPercent}%</span>
                </div>

                <div
                  className="h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-white/[0.08]"
                  role="presentation"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${Math.min(100, Math.max(budgetPercent, 2))}%`,
                      backgroundColor:
                        budgetPercent > 100
                          ? "#e11d48"
                          : budgetPercent >= 70
                            ? "#f59e0b"
                            : "#6366f1",
                    }}
                  />
                </div>

                <button
                  type="button"
                  disabled={parts.cart.length === 0}
                  onClick={async () => {
                    setError(null);
                    try {
                      await Promise.all(
                        parts.cart.map((gift) =>
                          api.updateGift(gift.id, {
                            stage: "purchased",
                            status: STAGE_STATUS.purchased,
                          })
                        )
                      );
                      toast.success(
                        parts.cart.length === 1
                          ? "Carrito comprado: a preparar el paquete 📦"
                          : `Carrito comprado: ${parts.cart.length} paquetes en preparación 📦`
                      );
                      onRefresh();
                    } catch (err) {
                      const text =
                        err instanceof Error
                          ? err.message
                          : "No se pudo marcar el carrito como comprado";
                      setError(text);
                      toast.error(text);
                    }
                  }}
                  className={cx(
                    btnPrimary,
                    "mt-1 w-full px-3 py-2 text-[12px]"
                  )}
                >
                  <GiftIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Marcar carrito como comprado
                </button>
              </div>
            </section>

            <section className={cx(SURFACE, "grid grid-cols-2 gap-2 p-2.5")}>
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
                  Dados (total)
                </p>
                <p className="mt-0.5 text-[15px] font-bold tabular-nums text-stone-900 dark:text-stone-100">
                  {money(givenTotal)}
                </p>
              </div>
              <div className="min-w-0 border-l border-stone-200/70 pl-2.5 dark:border-white/[0.08]">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
                  Recibidos
                </p>
                <p className="mt-0.5 text-[15px] font-bold tabular-nums text-emerald-600 dark:text-emerald-300">
                  {money(receivedTotal)}
                </p>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ---------- Pedidos entregados ---------- */}
      {tab === "delivered" && (
        <section className="space-y-2">
          {deliveredVisible.length === 0 ? (
            <div className={cx(SURFACE, "flex flex-col items-center px-4 py-9 text-center")}>
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300">
                <PackageCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-2 text-[12.5px] font-bold text-stone-700 dark:text-stone-200">
                {term ? "Sin resultados en el historial" : "Todavía no has entregado regalos"}
              </p>
              <p className="mt-0.5 max-w-[26rem] text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                {term
                  ? "Prueba con otro nombre, tienda u ocasión."
                  : "Cuando entregues un paquete aparecerá aquí para calificar su reacción."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {deliveredVisible.map((gift) => {
                const busy = busyId === gift.id;
                return (
                  <article key={gift.id} className={cx(SURFACE, "p-3")}>
                    <div className="flex items-start gap-2">
                      <GiftGlyph occasion={gift.occasion} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-bold text-stone-800 dark:text-stone-100">
                          {gift.item}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                          <span>{formatDateShort(gift.date)}</span>
                          {gift.occasion && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{gift.occasion}</span>
                            </>
                          )}
                          <StoreLine gift={gift} masked={false} />
                          {gift.price != null && (
                            <span className="font-semibold tabular-nums">
                              {money(gift.price)}
                            </span>
                          )}
                          <OwnerChip
                            gift={gift}
                            onOpenContact={onOpenContact}
                            show={isMe}
                          />
                        </p>
                      </div>
                      <StagePill stage="delivered" />
                    </div>

                    <GiftReviewPanel
                      gift={gift}
                      onRate={(rating) => void rateGift(gift, rating)}
                      busy={busy}
                      onSave={(value) => saveReactionNote(gift, value)}
                      title="Reseña de su reacción"
                    />

                    <div className="mt-1 flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => setModal({ gift })}
                        aria-label={`Editar ${gift.item}`}
                        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 motion-reduce:transition-none dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <DeleteButton
                        label={`Eliminar ${gift.item}`}
                        onDelete={() => removeGift(gift)}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---------- Recibidos ---------- */}
      {tab === "received" && (
        <section className="space-y-2">
          {receivedVisible.length === 0 ? (
            <div className={cx(SURFACE, "flex flex-col items-center px-4 py-9 text-center")}>
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-50 text-rose-400 dark:bg-rose-500/15 dark:text-rose-300">
                <Heart className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-2 text-[12.5px] font-bold text-stone-700 dark:text-stone-200">
                {term ? "Sin resultados en los recibidos" : "Todavía no hay regalos recibidos"}
              </p>
              <p className="mt-0.5 max-w-[26rem] text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                {term
                  ? "Prueba con otro nombre, tienda u ocasión."
                  : `Guarda aquí lo que ${isMe ? "te han regalado" : `${name} te ha regalado`} para recordarlo siempre.`}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {receivedVisible.map((gift) => {
                const busy = busyId === gift.id;
                const fromName = isMe
                  ? gift.contact_name
                    ? firstName(gift.contact_name)
                    : "alguien"
                  : name;
                return (
                  <article
                    key={gift.id}
                    className="overflow-hidden rounded-2xl border border-rose-200/70 bg-gradient-to-br from-rose-50/90 via-white to-amber-50/70 p-3 dark:border-rose-400/20 dark:from-[#2B2028] dark:via-[#251F23] dark:to-[#211F1C]"
                  >
                    <div className="flex items-start gap-2">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/85 text-rose-500 ring-1 ring-inset ring-rose-200/80 dark:bg-white/[0.06] dark:text-rose-300 dark:ring-rose-400/25">
                        <Heart className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-rose-600/90 dark:text-rose-300/90">
                          De {fromName} para ti
                        </p>
                        <p className="truncate text-[12.5px] font-bold text-stone-800 dark:text-stone-100">
                          {gift.item}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                          <span>{formatDateShort(gift.date)}</span>
                          {gift.occasion && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{gift.occasion}</span>
                            </>
                          )}
                          {gift.price != null && (
                            <span className="font-semibold tabular-nums">
                              ≈ {money(gift.price)}
                            </span>
                          )}
                        </p>
                      </div>
                      {isMe && gift.contact_name && onOpenContact && (
                        <button
                          type="button"
                          onClick={() => onOpenContact(gift.contact_id)}
                          aria-label={`Abrir la ficha de ${fromName}`}
                          className="shrink-0 rounded-full bg-white/80 px-2 py-1 text-[9.5px] font-bold uppercase tracking-wide text-rose-700 ring-1 ring-inset ring-rose-200/80 transition hover:bg-white motion-reduce:transition-none dark:bg-white/[0.06] dark:text-rose-200 dark:ring-rose-400/25"
                        >
                          Ver ficha
                        </button>
                      )}
                    </div>

                    {gift.notes && (
                      <p className="mt-2 rounded-xl bg-white/75 px-2.5 py-2 text-[11.5px] italic leading-snug text-stone-600 ring-1 ring-inset ring-rose-100/90 dark:bg-white/[0.04] dark:text-stone-300 dark:ring-white/[0.06]">
                        “{gift.notes}”
                      </p>
                    )}

                    {/* Tu reseña: lo que te pareció el regalo recibido */}
                    <GiftReviewPanel
                      gift={gift}
                      onRate={(rating) => void rateGift(gift, rating)}
                      busy={busy}
                      ratingLabel={`Calificar este regalo que te dieron de 1 a 5 estrellas: ${gift.item}`}
                      onSave={(value) => saveReactionNote(gift, value)}
                      emptyLabel="Añadir qué te pareció este regalo…"
                      placeholder="Ej. ¡Me encantó! Lo uso todos los días…"
                      fieldLabel="Tu nota sobre este regalo recibido"
                      editLabel="tu nota sobre este regalo"
                      tone="received"
                      title="Tu reseña"
                    />

                    <div className="mt-1 flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => setModal({ gift })}
                        aria-label={`Editar ${gift.item}`}
                        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-white/70 hover:text-stone-700 motion-reduce:transition-none dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <DeleteButton
                        label={`Eliminar ${gift.item}`}
                        onDelete={() => removeGift(gift)}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {modal && (
        <GiftFormModal
          contact={contact}
          gift={modal.gift}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            onRefresh();
          }}
        />
      )}
    </div>
  );
}
