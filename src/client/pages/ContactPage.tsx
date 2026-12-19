import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Cake,
  Clock3,
  Copy,
  Gift as GiftIcon,
  Heart,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Phone,
  Sparkles,
  Trash2,
  UserCheck,
  UserCircle2,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Contact, ContactDetail } from "../../shared/types";
import { api } from "../lib/api";
import { formatTuRelation } from "../../shared/ownerRelations";
import {
  formatBirthday,
  frequencyLabel,
  relativeToToday,
} from "../lib/format";
import { cardCls, circleTheme, cx } from "../lib/ui";
import {
  Avatar,
  CircleBadge,
  ErrorBanner,
  SkeletonCard,
  SkeletonLine,
  TagChip,
} from "../components/primitives";
import { ConfirmDialog } from "../components/Modal";
import { ContactDiscoveryAlbum } from "../components/ContactDiscoveryAlbum";
import { ContactRelationsView } from "../components/ContactRelationsView";
import { ContactGiftsView } from "../components/ContactGiftsView";
import { ContactDebtsView } from "../components/ContactDebtsView";
import { ContactInteractionsView } from "../components/ContactInteractionsView";
import { useToast } from "../lib/toast";
import {
  formatPhoneDisplay,
  getPhoneCountry,
  telHref,
  whatsappHref,
} from "../lib/phone";
import { formatMoney, summarizeDebtsByCurrency } from "../lib/finance";

type TabKey = "resumen" | "charlas" | "regalos" | "deudas" | "relaciones";

const TABS: Array<{ key: TabKey; label: string; icon: LucideIcon }> = [
  { key: "resumen", label: "Resumen y gustos", icon: Sparkles },
  { key: "charlas", label: "Charlas", icon: MessageCircle },
  { key: "regalos", label: "Regalos", icon: GiftIcon },
  { key: "deudas", label: "Deudas", icon: Wallet },
  { key: "relaciones", label: "Relaciones", icon: Users },
];

const DEBT_PILL_TONES = {
  emerald:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25 dark:hover:bg-emerald-500/25",
  rose: "bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25 dark:hover:bg-rose-500/25",
  neutral:
    "bg-stone-100 text-stone-600 ring-stone-200 hover:bg-stone-200/70 dark:bg-white/[0.07] dark:text-stone-300 dark:ring-white/[0.08] dark:hover:bg-white/[0.12]",
} as const;

export function ContactPage({
  id,
  refreshKey,
  me = null,
  onBack,
  backLabel = "Directorio",
  onOpenContact,
  onEdit,
  onDeleted,
  onDataChange,
}: {
  id: string;
  refreshKey: number;
  me?: Contact | null;
  onBack: () => void;
  backLabel?: string;
  onOpenContact: (id: string) => void;
  onEdit: (contact: ContactDetail) => void;
  onDeleted: () => void;
  onDataChange: () => void;
}) {
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [tab, setTab] = useState<TabKey>("resumen");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const toast = useToast();
  const [savingMe, setSavingMe] = useState(false);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  /** Sube cada vez que se pulsa «Nueva charla» para enfocar la barra del chat. */
  const [chatFocusToken, setChatFocusToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const result = await api.getContact(id);
        if (!cancelled) setDetail(result.contact);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "No se pudo cargar la ficha"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id, refreshKey, reloadToken]);

  // En móvil la barra de pestañas se desplaza en horizontal: al cambiar de
  // sección centramos la pestaña activa para que nunca quede cortada.
  useEffect(() => {
    const container = tabsRef.current;
    if (!container || container.scrollWidth <= container.clientWidth) return;
    const active = container.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]'
    );
    active?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab]);

  const refresh = useCallback(() => {
    onDataChange();
  }, [onDataChange]);

  async function toggleMeFlag(next: boolean) {
    if (!detail || savingMe) return;
    setSavingMe(true);
    try {
      await api.setContactMe(detail.id, next);
      toast.success(
        next ? "Marcado como tu perfil" : "Quitado como mi perfil"
      );
      refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar tu perfil"
      );
    } finally {
      setSavingMe(false);
    }
  }

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <div className="h-4 w-36 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60" />
        <div className="overflow-hidden rounded-3xl border border-stone-200/75 bg-white/95 dark:border-white/[0.08] dark:bg-[#211F1C]">
          <div className="h-28 skeleton-shimmer bg-stone-200/60 dark:bg-[#34302B]/60 sm:h-36" />
          <div className="space-y-3 px-4 pb-6 sm:px-6">
            <div className="-mt-12 h-24 w-24 skeleton-shimmer rounded-[1.75rem] bg-stone-200/80 ring-4 ring-white dark:bg-[#34302B]/70 dark:ring-[#211F1C]" />
            <SkeletonLine className="h-6 w-52" />
            <SkeletonLine className="w-72" />
            <div className="flex flex-wrap gap-2 pt-2">
              <div className="h-6 w-24 skeleton-shimmer rounded-full bg-stone-200/70 dark:bg-[#34302B]/60" />
              <div className="h-6 w-28 skeleton-shimmer rounded-full bg-stone-200/70 dark:bg-[#34302B]/60" />
              <div className="h-6 w-20 skeleton-shimmer rounded-full bg-stone-200/70 dark:bg-[#34302B]/60" />
            </div>
          </div>
        </div>
        <SkeletonCard className="h-56" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-stone-400 hover:text-slate-800 dark:hover:text-stone-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a {backLabel}
        </button>
        <ErrorBanner
          message={error ?? "No se encontró esta persona"}
          onRetry={() => setReloadToken((token) => token + 1)}
        />
      </div>
    );
  }

  const theme = circleTheme[detail.circle];
  const lastContact = relativeToToday(detail.last_contact_at);
  const phoneDisplay = detail.phone ? formatPhoneDisplay(detail.phone) : "";
  const phoneCountry = getPhoneCountry(detail.phone);
  const phoneTel = telHref(detail.phone);
  const phoneWhatsapp = whatsappHref(detail.phone);
  const openDebtSummary = summarizeDebtsByCurrency(detail.debts ?? []);
  const relationLabel = detail.is_me
    ? null
    : formatTuRelation(detail.me_relation);
  const counts: Record<TabKey, number> = {
    resumen: detail.preferences.length,
    charlas: detail.interactions.length,
    regalos: detail.gifts.length,
    deudas: (detail.debts ?? []).filter((debt) => debt.status === "open").length,
    relaciones: detail.relationships.length,
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-stone-400 transition hover:text-slate-800 dark:hover:text-stone-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a {backLabel}
        </button>
        {error && (
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="text-xs font-semibold text-rose-600"
          >
            Recargar
          </button>
        )}
      </div>

      {error && <ErrorBanner message={error} />}

      <section className={cx(cardCls, "overflow-hidden")}>
        <div
          className={cx(
            "relative h-24 overflow-hidden bg-stone-100 dark:bg-white/[0.05] sm:h-28"
          )}
        >
          <div
            className={cx(
              "absolute inset-0 bg-gradient-to-br opacity-[0.55] dark:opacity-30",
              theme.gradient
            )}
          />
          <span className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/25 blur-[2px]" />
          <span className="absolute right-20 top-4 h-16 w-16 rounded-full bg-white/15" />
          <div className="absolute inset-0 bg-gradient-to-t from-white/50 to-transparent dark:from-[#211F1C]/60" />
        </div>

        <div className="px-4 pb-5 sm:px-6">
          <div className="relative z-10 -mt-12 flex flex-wrap items-end gap-3 sm:-mt-14">
            <span className="relative shrink-0">
              <span
                className={cx(
                  "absolute -inset-2 rounded-[2.2rem] bg-gradient-to-br opacity-30 blur-lg",
                  theme.gradient
                )}
              />
              <Avatar
                name={detail.name}
                avatar={detail.avatar}
                circle={detail.circle}
                size="hero"
                className="relative ring-4 ring-white dark:ring-[#211F1C]"
              />
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-bold tracking-[-0.02em] text-slate-900 dark:text-[#F5F2ED] sm:text-3xl">
              {detail.name}
            </h1>
            <CircleBadge circle={detail.circle} />
            {detail.is_me ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25">
                <UserCheck className="h-3.5 w-3.5" />
                Tú
              </span>
            ) : (
              relationLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20">
                  <Heart className="h-3 w-3" />
                  {relationLabel}
                </span>
              )
            )}
          </div>
          {detail.nickname && (
            <p className="mt-0.5 text-sm text-slate-500 dark:text-stone-400">
              «{detail.nickname}»
            </p>
          )}

          {detail.tags && detail.tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {detail.tags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
            </div>
          )}

          {openDebtSummary.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {openDebtSummary.map((item) => {
                const tone =
                  item.net > 0
                    ? "emerald"
                    : item.net < 0
                      ? "rose"
                      : "neutral";
                const label =
                  item.net > 0
                    ? `Te debe ${formatMoney(item.net, item.currency)}`
                    : item.net < 0
                      ? `Le debes ${formatMoney(Math.abs(item.net), item.currency)}`
                      : `Balance ${formatMoney(0, item.currency)} (pendientes)`;
                return (
                  <button
                    key={item.currency}
                    type="button"
                    onClick={() => setTab("deudas")}
                    title="Ver deudas con esta persona"
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition active:scale-[0.98]",
                      DEBT_PILL_TONES[tone]
                    )}
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {phoneTel && (
              <QuickAction icon={Phone} label="Llamar" href={phoneTel} />
            )}
            {phoneWhatsapp && (
              <QuickAction
                icon={MessageCircle}
                label="WhatsApp"
                href={phoneWhatsapp}
                tone="accent"
                external
              />
            )}
            {detail.email && (
              <QuickAction
                icon={Mail}
                label="Correo"
                href={`mailto:${detail.email}`}
                tone="primary"
              />
            )}
            <QuickAction
              icon={MessageSquarePlus}
              label="Nueva charla"
              onClick={() => {
                setTab("charlas");
                setChatFocusToken((value) => value + 1);
              }}
            />
            <QuickAction
              icon={Pencil}
              label="Editar"
              onClick={() => onEdit(detail)}
            />
            <QuickAction
              icon={detail.is_me ? UserCheck : UserCircle2}
              label={detail.is_me ? "Mi perfil ✓" : "Soy yo"}
              title={
                detail.is_me
                  ? "Quitar como mi perfil"
                  : "Marcar como mi perfil"
              }
              onClick={() => void toggleMeFlag(!detail.is_me)}
              tone={detail.is_me ? "accent" : "neutral"}
            />
            <QuickAction
              icon={Trash2}
              label="Eliminar"
              onClick={() => setConfirmDelete(true)}
              tone="danger"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-stone-200/70 pt-4 dark:border-white/[0.06] sm:grid-cols-2 lg:grid-cols-3">
            {detail.phone && (
              <InfoCard
                icon={Phone}
                label="Teléfono"
                value={`${phoneCountry ? `${phoneCountry.flag} ` : ""}${phoneDisplay}`}
                action={
                  <CopyButton
                    value={detail.phone}
                    copyLabel="teléfono"
                    successLabel="Teléfono copiado"
                  />
                }
              />
            )}
            {detail.email && (
              <InfoCard
                icon={Mail}
                label="Correo"
                value={detail.email}
                action={
                  <CopyButton
                    value={detail.email}
                    copyLabel="correo"
                    successLabel="Correo copiado"
                  />
                }
              />
            )}
            {detail.birthday && (
              <InfoCard
                icon={Cake}
                label="Cumpleaños"
                value={formatBirthday(detail.birthday)}
              />
            )}
            {detail.city && (
              <InfoCard icon={MapPin} label="Ciudad" value={detail.city} />
            )}
            {detail.how_we_met && (
              <InfoCard
                icon={MessageCircle}
                label="Cómo nos conocimos"
                value={detail.how_we_met}
              />
            )}
            <InfoCard
              icon={Clock3}
              label="Seguimiento"
              value={lastContact.label}
              hint={frequencyLabel(detail.ideal_contact_frequency_days)}
              dot={TONE_DOTS[contactHealth(detail)]}
            />
          </div>
        </div>
      </section>

      <div
        ref={tabsRef}
        role="tablist"
        aria-label="Secciones de la ficha"
        className="scrollbar-none flex items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C] sm:grid sm:grid-cols-5 sm:overflow-visible"
      >
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-selected={active}
              role="tab"
              className={cx(
                "inline-flex min-w-0 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold transition sm:gap-2 sm:text-[13px]",
                active
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-stone-400 dark:hover:bg-white/[0.05] dark:hover:text-stone-100"
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              <span
                className={cx(
                  "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                  active
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-500 dark:bg-white/[0.07] dark:text-stone-400"
                )}
              >
                {counts[item.key]}
              </span>
            </button>
          );
        })}
      </div>

      {tab === "resumen" && (
        <ContactDiscoveryAlbum contact={detail} onRefresh={refresh} />
      )}
      {tab === "charlas" && (
        <ContactInteractionsView
          contact={detail}
          me={me}
          onRefresh={refresh}
          focusToken={chatFocusToken}
        />
      )}
      {tab === "regalos" && (
        <ContactGiftsView
          contact={detail}
          onRefresh={refresh}
          onOpenContact={onOpenContact}
          onOpenAlbum={() => setTab("resumen")}
        />
      )}
      {tab === "deudas" && (
        <ContactDebtsView contact={detail} me={me} onRefresh={refresh} />
      )}
      {tab === "relaciones" && (
        <ContactRelationsView
          contact={detail}
          onRefresh={refresh}
          onOpenContact={onOpenContact}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Eliminar contacto"
          confirmLabel="Eliminar contacto"
          description={
            <>
              Vas a eliminar a <strong>{detail.name}</strong> junto con sus
              gustos, charlas, regalos y relaciones. Los demás contactos no se
              borran.
            </>
          }
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await api.deleteContact(detail.id);
            setConfirmDelete(false);
            onDeleted();
          }}
        />
      )}
    </div>
  );
}

/* ---------- Header info ---------- */

type ChipTone = "neutral" | "rose" | "amber" | "emerald";

const TONE_DOTS: Record<ChipTone, string> = {
  neutral: "bg-stone-300 dark:bg-stone-600",
  rose: "bg-rose-500",
  amber: "bg-amber-500",
  emerald: "bg-emerald-500",
};

/** Semáforo de salud según días desde el último contacto y la frecuencia ideal. */
function contactHealth(contact: ContactDetail): ChipTone {
  // En tu propio perfil no tiene sentido la alarma de seguimiento.
  if (contact.is_me) return "neutral";
  const frequency = contact.ideal_contact_frequency_days ?? 0;
  // Sin frecuencia definida no puede haber retraso: nunca alarmar en rojo.
  if (frequency <= 0) return "neutral";
  if (!contact.last_contact_at) return "rose";
  const days = relativeToToday(contact.last_contact_at).days;
  if (days === null) return "neutral";
  if (days <= frequency) return "emerald";
  if (days <= frequency * 2) return "amber";
  return "rose";
}

/** Tarjeta compacta de metadatos dentro del hero. */
function InfoCard({
  icon: Icon,
  label,
  value,
  hint,
  dot,
  action,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  dot?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-stone-200/70 bg-stone-50/60 px-3 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-stone-500 ring-1 ring-stone-200/70 dark:bg-white/[0.06] dark:text-stone-300 dark:ring-white/[0.06]">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {dot && (
            <span
              aria-hidden="true"
              className={cx("h-1.5 w-1.5 shrink-0 rounded-full", dot)}
            />
          )}
          <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            {label}
          </p>
        </div>
        <p className="truncate text-sm font-semibold text-stone-800 dark:text-[#F5F2ED]">
          {value}
        </p>
        {hint && (
          <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
            {hint}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

type QuickTone = "neutral" | "accent" | "primary" | "danger";

const QUICK_TONES: Record<QuickTone, string> = {
  neutral:
    "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 focus-visible:ring-stone-200 dark:border-white/[0.08] dark:bg-[#2A2723] dark:text-stone-200 dark:hover:bg-[#34302B]",
  accent:
    "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 focus-visible:ring-emerald-200 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25",
  primary:
    "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 focus-visible:ring-indigo-200 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25",
  danger:
    "border-rose-200 bg-white text-rose-600 hover:bg-rose-50 focus-visible:ring-rose-200 dark:border-rose-400/30 dark:bg-[#2A2723] dark:text-rose-300 dark:hover:bg-rose-500/15",
};

/** Botón de acción rápida del hero (enlace o acción). */
function QuickAction({
  icon: Icon,
  label,
  href,
  onClick,
  tone = "neutral",
  external,
  title,
}: {
  icon: LucideIcon;
  label: string;
  href?: string;
  onClick?: () => void;
  tone?: QuickTone;
  external?: boolean;
  title?: string;
}) {
  const classes = cx(
    "inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-sm transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 dark:shadow-none sm:text-sm",
    QUICK_TONES[tone]
  );
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        className={classes}
        title={title}
        aria-label={title}
        {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={classes}
      title={title}
      aria-label={title}
    >
      {content}
    </button>
  );
}

/** Copia un dato al portapapeles con confirmación por toast. */
function CopyButton({
  value,
  copyLabel,
  successLabel,
}: {
  value: string;
  copyLabel: string;
  successLabel: string;
}) {
  const toast = useToast();
  return (
    <button
      type="button"
      title={`Copiar ${copyLabel}`}
      aria-label={`Copiar ${copyLabel}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(successLabel);
        } catch {
          toast.error("No se pudo copiar");
        }
      }}
      className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-white hover:text-stone-700 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-200 dark:text-stone-500 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
    >
      <Copy className="h-3.5 w-3.5" />
    </button>
  );
}

