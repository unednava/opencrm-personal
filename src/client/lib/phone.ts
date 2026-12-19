/**
 * Utilidades para códigos de país/área telefónicos, formateo y enlaces directos.
 */

export interface CountryDialCode {
  code: string;
  name: string;
  dial: string;
  flag: string;
  placeholder: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCode[] = [
  { code: "VE", name: "Venezuela", dial: "+58", flag: "🇻🇪", placeholder: "414 123 4567" },
  { code: "CO", name: "Colombia", dial: "+57", flag: "🇨🇴", placeholder: "300 123 4567" },
  { code: "MX", name: "México", dial: "+52", flag: "🇲🇽", placeholder: "55 1234 5678" },
  { code: "ES", name: "España", dial: "+34", flag: "🇪🇸", placeholder: "612 345 678" },
  { code: "US", name: "EE.UU. / Canadá", dial: "+1", flag: "🇺🇸", placeholder: "555 123 4567" },
  { code: "AR", name: "Argentina", dial: "+54", flag: "🇦🇷", placeholder: "9 11 1234 5678" },
  { code: "CL", name: "Chile", dial: "+56", flag: "🇨🇱", placeholder: "9 1234 5678" },
  { code: "PE", name: "Perú", dial: "+51", flag: "🇵🇪", placeholder: "912 345 678" },
  { code: "EC", name: "Ecuador", dial: "+593", flag: "🇪🇨", placeholder: "99 123 4567" },
  { code: "PA", name: "Panamá", dial: "+507", flag: "🇵🇦", placeholder: "6123 4567" },
  { code: "CR", name: "Costa Rica", dial: "+506", flag: "🇨🇷", placeholder: "8123 4567" },
  { code: "UY", name: "Uruguay", dial: "+598", flag: "🇺🇾", placeholder: "91 234 567" },
  { code: "PY", name: "Paraguay", dial: "+595", flag: "🇵🇾", placeholder: "981 123 456" },
  { code: "BO", name: "Bolivia", dial: "+591", flag: "🇧🇴", placeholder: "7123 4567" },
  { code: "GT", name: "Guatemala", dial: "+502", flag: "🇬🇹", placeholder: "5123 4567" },
  { code: "SV", name: "El Salvador", dial: "+503", flag: "🇸🇻", placeholder: "7123 4567" },
  { code: "HN", name: "Honduras", dial: "+504", flag: "🇭🇳", placeholder: "9123 4567" },
  { code: "NI", name: "Nicaragua", dial: "+505", flag: "🇳🇮", placeholder: "8123 4567" },
  { code: "BR", name: "Brasil", dial: "+55", flag: "🇧🇷", placeholder: "11 91234 5678" },
  { code: "GB", name: "Reino Unido", dial: "+44", flag: "🇬🇧", placeholder: "7700 900123" },
  { code: "FR", name: "Francia", dial: "+33", flag: "🇫🇷", placeholder: "6 12 34 56 78" },
  { code: "DE", name: "Alemania", dial: "+49", flag: "🇩🇪", placeholder: "151 23456789" },
  { code: "IT", name: "Italia", dial: "+39", flag: "🇮🇹", placeholder: "312 345 6789" },
  { code: "PT", name: "Portugal", dial: "+351", flag: "🇵🇹", placeholder: "912 345 678" },
];

export const DEFAULT_DIAL_CODE = "+58";

// Ordenados de más largo a más corto para evitar falsos positivos (+593 antes que +59, etc.)
const DIAL_CODES_BY_LENGTH = [...COUNTRY_DIAL_CODES].sort(
  (a, b) => b.dial.length - a.dial.length
);

export interface ParsedPhone {
  dialCode: string;
  localNumber: string;
  isCustom: boolean;
}

/**
 * Agrupa dígitos locales de forma legible según el prefijo.
 */
export function formatLocalDigits(dialCode: string, rawLocal: string): string {
  const digits = rawLocal.replace(/\D/g, "");
  if (!digits) return rawLocal.trim();

  if (dialCode === "+58" || dialCode === "+57" || dialCode === "+1") {
    if (digits.length === 10) {
      return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
    }
  }
  if (dialCode === "+52" && digits.length === 10) {
    return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
  }
  if (dialCode === "+34" && digits.length === 9) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 9) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 8) {
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }

  return digits.replace(/(\d{3,4})(?=\d)/g, "$1 ").trim();
}

export function getPhoneCountry(
  raw: string | null | undefined
): CountryDialCode | null {
  if (!raw) return null;
  const compact = raw.trim().replace(/[\s\-()]/g, "");
  if (!compact.startsWith("+")) return null;
  return DIAL_CODES_BY_LENGTH.find((c) => compact.startsWith(c.dial)) ?? null;
}

/**
 * Divide un número guardado (ej. "+584141234567" o "+58 414 123 4567")
 * en código de país y número local.
 */
export function parsePhone(raw: string | null | undefined): ParsedPhone {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { dialCode: DEFAULT_DIAL_CODE, localNumber: "", isCustom: false };
  }

  const normalized = trimmed.startsWith("00")
    ? `+${trimmed.slice(2)}`
    : trimmed;

  if (normalized.startsWith("+")) {
    const compact = normalized.replace(/[\s\-()]/g, "");
    const known = DIAL_CODES_BY_LENGTH.find((c) => compact.startsWith(c.dial));
    if (known) {
      const rest = compact.slice(known.dial.length);
      return {
        dialCode: known.dial,
        localNumber: formatLocalDigits(known.dial, rest),
        isCustom: false,
      };
    }

    // Código personalizado: +XXX seguido de espacio o dígitos
    const customMatch = /^(\+\d{1,4})[\s\-]*(.*)$/.exec(normalized);
    if (customMatch) {
      return {
        dialCode: customMatch[1],
        localNumber: customMatch[2].trim(),
        isCustom: true,
      };
    }
  }

  // Sin prefijo +: mantenemos el código por defecto y dejamos el texto local
  return {
    dialCode: DEFAULT_DIAL_CODE,
    localNumber: trimmed,
    isCustom: false,
  };
}

/**
 * Compone un teléfono listo para guardar (ej. "+58 414 123 4567").
 */
export function composePhone(
  dialCode: string,
  localNumber: string
): string | null {
  const localClean = localNumber.trim();
  if (!localClean) return null;

  // Si el usuario pegó un número completo con "+" en el campo local, respetarlo
  if (localClean.startsWith("+")) {
    const parsed = parsePhone(localClean);
    const formatted = formatLocalDigits(parsed.dialCode, parsed.localNumber);
    return `${parsed.dialCode} ${formatted}`.trim();
  }

  const codeClean = dialCode.trim();
  const normalizedCode = codeClean
    ? codeClean.startsWith("+")
      ? codeClean
      : `+${codeClean.replace(/\D/g, "")}`
    : "";

  const formattedLocal = formatLocalDigits(normalizedCode, localClean);
  if (!normalizedCode) return formattedLocal || null;
  return `${normalizedCode} ${formattedLocal}`.trim();
}

/**
 * Formatea un número guardado para mostrarlo limpio en tarjetas y fichas.
 */
export function formatPhoneDisplay(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith("+") && !trimmed.startsWith("00")) {
    return trimmed;
  }
  const parsed = parsePhone(trimmed);
  if (!parsed.localNumber) return trimmed;
  return `${parsed.dialCode} ${parsed.localNumber}`;
}

/**
 * Devuelve un enlace `tel:` limpio con solo `+` y dígitos.
 */
export function telHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^\d+]/g, "");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 5) return null;
  return `tel:${cleaned.startsWith("+") ? cleaned : digits}`;
}

/**
 * Devuelve un enlace `https://wa.me/...` con los dígitos internacionales.
 */
export function whatsappHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}`;
}
