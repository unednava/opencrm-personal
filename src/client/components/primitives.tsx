import { useState, type ReactNode } from "react";
import { Check, Loader2, Trash2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Circle, Tag } from "../../shared/types";
import { initials } from "../lib/format";
import { isImageAvatar, resolveAvatarSrc } from "../lib/avatar";
import { circleTheme, cx, labelCls } from "../lib/ui";

/* ---------- Avatar ---------- */

const avatarSizes = {
  xs: "h-6 w-6 rounded-full text-[11px]",
  sm: "h-9 w-9 rounded-xl text-lg",
  md: "h-11 w-11 rounded-2xl text-xl",
  lg: "h-14 w-14 rounded-2xl text-2xl",
  xl: "h-20 w-20 rounded-3xl text-4xl",
  hero: "h-24 w-24 rounded-[1.75rem] text-5xl",
} as const;

export function Avatar({
  name,
  avatar,
  circle,
  size = "md",
  className,
}: {
  name: string;
  avatar: string | null;
  circle: Circle;
  size?: keyof typeof avatarSizes;
  className?: string;
}) {
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const theme = circleTheme[circle];
  const resolvedSrc = resolveAvatarSrc(avatar);
  const showImage =
    typeof avatar === "string" &&
    resolvedSrc !== null &&
    failedAvatar !== avatar;

  if (showImage) {
    return (
      <div
        className={cx(
          "flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-sm ring-1 ring-stone-200/80 dark:bg-[#2A2723] dark:ring-white/[0.08]",
          avatarSizes[size],
          className
        )}
      >
        <img
          src={resolvedSrc}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          onError={() => setFailedAvatar(avatar)}
        />
      </div>
    );
  }

  if (avatar && !isImageAvatar(avatar)) {
    return (
      <div
        className={cx(
          "flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-sm ring-1 ring-stone-200/80 dark:bg-[#2A2723] dark:ring-white/[0.08]",
          avatarSizes[size],
          className
        )}
        aria-hidden="true"
      >
        <span className="leading-none">{avatar}</span>
      </div>
    );
  }

  return (
    <div
      className={cx(
        "flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br font-bold text-white shadow-sm",
        theme.gradient,
        avatarSizes[size],
        className
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </div>
  );
}

/* ---------- Circle badge ---------- */

export function CircleBadge({
  circle,
  className,
}: {
  circle: Circle;
  className?: string;
}) {
  const theme = circleTheme[circle];
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        theme.badge,
        className
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", theme.dot)} />
      {circle}
    </span>
  );
}

/* ---------- Tag chip ---------- */

function safeColor(color?: string): string {
  return color && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : "#6366f1";
}

export function TagChip({ tag }: { tag: Pick<Tag, "name" | "color"> }) {
  const color = safeColor(tag.color);
  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium dark:brightness-150 dark:saturate-150"
      style={{
        color,
        backgroundColor: `${color}14`,
        borderColor: `${color}33`,
      }}
    >
      {tag.name}
    </span>
  );
}

/* ---------- Field / inputs ---------- */

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cx("block min-w-0", className)}>
      <span className={labelCls}>{label}</span>
      {children}
      {hint && (
        <span className="mt-1 block text-[11px] leading-4 text-stone-400 dark:text-stone-500">
          {hint}
        </span>
      )}
    </label>
  );
}

/* ---------- Editorial page header ---------- */

export function PageHeader({
  eyebrow,
  badge,
  title,
  subtitle,
  actions,
  className,
}: {
  eyebrow?: string;
  badge?: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cx(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        {(eyebrow || badge) && (
          <div className="flex flex-wrap items-center gap-2">
            {eyebrow && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
                {eyebrow}
              </p>
            )}
            {badge}
          </div>
        )}
        <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-stone-900 sm:text-[32px] dark:text-[#F5F2ED]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-500 dark:text-stone-400">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

/* ---------- Empty state ---------- */

function EmptyDecoration() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 160 60"
      className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-14 w-40 text-amber-300/45 dark:text-amber-400/15"
      fill="none"
    >
      <circle cx="30" cy="34" r="14" fill="currentColor" opacity="0.35" />
      <circle cx="128" cy="22" r="9" fill="currentColor" opacity="0.5" />
      <circle cx="96" cy="48" r="5" fill="currentColor" opacity="0.4" />
      <path
        d="M44 30 C 66 6, 96 6, 119 21"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="motion-safe:animate-fade-in relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-3xl border border-dashed border-stone-200/80 bg-gradient-to-b from-white/95 to-stone-50/80 px-5 pb-8 pt-12 text-center shadow-[0_1px_2px_rgba(68,44,20,0.04),0_10px_30px_-18px_rgba(68,44,20,0.18)] dark:border-white/[0.08] dark:from-[#211F1C] dark:to-[#1B1917] dark:shadow-none">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full bg-gradient-to-b from-amber-100/70 via-orange-50/40 to-transparent blur-2xl dark:from-amber-500/10 dark:via-orange-500/5 dark:to-transparent"
      />
      <EmptyDecoration />
      <span className="relative grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-amber-50 via-stone-50 to-orange-50 text-amber-700 shadow-sm ring-1 ring-amber-100/80 dark:from-amber-500/15 dark:via-white/[0.04] dark:to-orange-500/10 dark:text-amber-200 dark:ring-amber-400/20">
        <Icon className="h-5 w-5" />
      </span>
      <p className="relative text-sm font-semibold text-stone-800 dark:text-[#F5F2ED]">
        {title}
      </p>
      {description && (
        <p className="relative max-w-xs text-xs leading-5 text-stone-500 dark:text-stone-400">
          {description}
        </p>
      )}
      {action && <div className="relative mt-1">{action}</div>}
    </div>
  );
}

/* ---------- Skeletons ---------- */

export function SkeletonLine({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "h-3 skeleton-shimmer rounded-full bg-stone-200/80 dark:bg-[#34302B]/60",
        className
      )}
    />
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Cargando"
      className={cx(
        "flex items-center gap-3 rounded-2xl border border-stone-200/70 bg-white p-4 dark:border-white/[0.08] dark:bg-[#211F1C]",
        className
      )}
    >
      <div className="h-11 w-11 shrink-0 skeleton-shimmer rounded-2xl bg-stone-200/80 dark:bg-[#34302B]/60" />
      <div className="min-w-0 flex-1 space-y-2">
        <SkeletonLine className="w-2/5" />
        <SkeletonLine className="w-3/4" />
      </div>
    </div>
  );
}

export function SkeletonKanban({ columns = 4 }: { columns?: number }) {
  return (
    <div
      role="status"
      aria-label="Cargando tablero"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {Array.from({ length: columns }, (_, column) => (
        <div
          key={column}
          className="space-y-3 rounded-2xl bg-stone-100/70 p-3 dark:bg-[#211F1C]/60"
        >
          <SkeletonLine className="h-4 w-1/3" />
          {Array.from({ length: 3 - (column % 2) }, (_, card) => (
            <div
              key={card}
              className="space-y-2 rounded-xl border border-stone-200/70 bg-white p-3 dark:border-white/[0.08] dark:bg-[#211F1C]"
            >
              <SkeletonLine className="w-4/5" />
              <SkeletonLine className="w-1/2" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
/* ---------- Spinner ---------- */

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={cx("h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400", className)}
    />
  );
}

export function PageLoader({ label }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-stone-500 dark:text-stone-400">
      <Spinner className="h-6 w-6" />
      <p className="text-sm">{label ?? "Cargando…"}</p>
    </div>
  );
}

/* ---------- Error banner ---------- */

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-300">
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 shadow-sm ring-1 ring-rose-200 hover:bg-rose-100 dark:bg-[#2A2723] dark:text-rose-300 dark:ring-rose-400/30 dark:hover:bg-[#34302B]"
        >
          Reintentar
        </button>
      )}
    </div>
  );
}

/* ---------- Inline delete with confirmation ---------- */

export function DeleteButton({
  onDelete,
  label = "Eliminar",
}: {
  onDelete: () => void | Promise<void>;
  label?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => setConfirming(true)}
        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-1.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30">
      <span className="hidden sm:inline">¿Seguro?</span>
      <button
        type="button"
        disabled={working}
        onClick={async () => {
          setWorking(true);
          try {
            await onDelete();
          } finally {
            setWorking(false);
            setConfirming(false);
          }
        }}
        className="rounded p-0.5 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
        aria-label="Confirmar eliminación"
      >
        {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        disabled={working}
        onClick={() => setConfirming(false)}
        className="rounded p-0.5 text-stone-500 hover:bg-white disabled:opacity-50 dark:text-stone-400 dark:hover:bg-[#34302B]"
        aria-label="Cancelar"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

