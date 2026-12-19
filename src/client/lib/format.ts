const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

const MONTHS_LONG = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = parseISODate(value);
  if (!date) return value;
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateShort(value: string | null | undefined): string {
  if (!value) return "—";
  const date = parseISODate(value);
  if (!date) return value;
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function formatBirthday(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(?:(\d{4})-|--)(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    value.trim()
  );
  if (!match) return value;
  const month = MONTHS_SHORT[Number(match[2]) - 1] ?? match[2];
  const day = Number(match[3]);
  return match[1] ? `${day} ${month} ${match[1]}` : `${day} ${month}`;
}

export function todayLongLabel(): string {
  const label = new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

export interface RelativeDate {
  label: string;
  days: number | null;
}

export function relativeToToday(value: string | null | undefined): RelativeDate {
  if (!value) return { label: "Sin registro", days: null };
  const date = parseISODate(value);
  if (!date) return { label: "Sin registro", days: null };

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);

  if (diff < 0) return { label: formatDateShort(value), days: diff };
  if (diff === 0) return { label: "Hoy", days: 0 };
  if (diff === 1) return { label: "Ayer", days: 1 };
  if (diff < 30) return { label: `Hace ${diff} días`, days: diff };
  if (diff < 365) {
    const months = Math.floor(diff / 30);
    return {
      label: `Hace ${months} ${months === 1 ? "mes" : "meses"}`,
      days: diff,
    };
  }
  const years = Math.floor(diff / 365);
  return {
    label: `Hace ${years} ${years === 1 ? "año" : "años"}`,
    days: diff,
  };
}

export function frequencyLabel(days: number | null | undefined): string {
  if (!days || days <= 0) return "Sin frecuencia definida";
  if (days === 1) return "Cada día";
  if (days === 7) return "Cada semana";
  if (days === 14) return "Cada 2 semanas";
  if (days === 30) return "Cada mes";
  return `Cada ${days} días`;
}

export function daysLabel(days: number): string {
  if (days <= 0) return "Hoy";
  if (days === 1) return "Mañana";
  return `En ${days} días`;
}

export function formatPrice(price: number | null | undefined): string | null {
  if (price === null || price === undefined) return null;
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function monthLong(monthIndex: number): string {
  return MONTHS_LONG[monthIndex] ?? "";
}
