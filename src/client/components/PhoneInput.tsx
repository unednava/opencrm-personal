import { useEffect, useRef, useState } from "react";
import {
  COUNTRY_DIAL_CODES,
  DEFAULT_DIAL_CODE,
  composePhone,
  formatLocalDigits,
  parsePhone,
} from "../lib/phone";

const CUSTOM_VALUE = "custom";

// De prefijo más largo a más corto para no confundir +593 con +59, etc.
const DIAL_CODES_BY_LENGTH = [...COUNTRY_DIAL_CODES].sort(
  (a, b) => b.dial.length - a.dial.length
);

const groupCls =
  "flex w-full min-w-0 max-w-full items-stretch overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm transition focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 dark:border-white/[0.08] dark:bg-[#2A2723]/80 dark:shadow-none dark:focus-within:border-indigo-400 dark:focus-within:ring-indigo-400/25";

const selectCls =
  "max-w-[10.25rem] sm:max-w-[10.5rem] shrink-0 cursor-pointer border-0 border-r border-stone-200/80 bg-transparent py-2 pl-2.5 pr-1 text-base font-medium text-stone-700 outline-none disabled:cursor-not-allowed dark:border-white/[0.08] dark:bg-transparent dark:text-[#F5F2ED] sm:text-sm";

const customCodeCls =
  "w-[4.25rem] shrink-0 border-0 border-r border-stone-200/80 bg-transparent px-2.5 py-2 text-base font-semibold tabular-nums text-stone-700 outline-none placeholder:font-normal placeholder:text-stone-400 disabled:cursor-not-allowed dark:border-white/[0.08] dark:bg-transparent dark:text-[#F5F2ED] dark:placeholder:text-stone-500 sm:text-sm";

const localInputCls =
  "min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-base text-stone-900 outline-none placeholder:text-stone-400 disabled:cursor-not-allowed disabled:text-stone-500 dark:bg-transparent dark:text-[#F5F2ED] dark:placeholder:text-stone-500 dark:disabled:text-stone-500 sm:text-sm";

/**
 * Campo de teléfono controlado con selector de código de país (bandera + prefijo).
 *
 * - `value` guarda el número completo tal como se compone con `composePhone`
 *   (ej. "+58 414 123 4567").
 * - Al pegar un número internacional completo en el campo local, detecta el
 *   prefijo con `parsePhone` y actualiza ambos campos.
 */
export function PhoneInput({
  value,
  onChange,
  id,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
}) {
  const [dialCode, setDialCode] = useState(() => parsePhone(value).dialCode);
  const [localNumber, setLocalNumber] = useState(
    () => parsePhone(value).localNumber
  );
  const [customMode, setCustomMode] = useState(
    () => parsePhone(value).isCustom
  );
  const [customDigits, setCustomDigits] = useState(() => {
    const parsed = parsePhone(value);
    return parsed.isCustom ? parsed.dialCode.replace(/\D/g, "") : "";
  });
  const syncedRef = useRef(value);

  // Sincroniza cuando el padre cambia el valor por su cuenta (ej. abrir el modal).
  useEffect(() => {
    if (value === syncedRef.current) return;
    syncedRef.current = value;
    const parsed = parsePhone(value);
    setDialCode(parsed.isCustom ? DEFAULT_DIAL_CODE : parsed.dialCode);
    setLocalNumber(parsed.localNumber);
    setCustomMode(parsed.isCustom);
    setCustomDigits(parsed.isCustom ? parsed.dialCode.replace(/\D/g, "") : "");
  }, [value]);

  const activeDial = customMode
    ? customDigits
      ? `+${customDigits}`
      : ""
    : dialCode;

  const country = COUNTRY_DIAL_CODES.find((item) => item.dial === dialCode);
  const placeholder = customMode
    ? "Número local"
    : (country?.placeholder ?? "555 123 4567");

  function emit(nextDial: string, nextLocal: string) {
    const composed = composePhone(nextDial, nextLocal) ?? "";
    syncedRef.current = composed;
    onChange(composed);
  }

  function handleCountryChange(next: string) {
    if (next === CUSTOM_VALUE) {
      setCustomMode(true);
      emit(customDigits ? `+${customDigits}` : "", localNumber);
      return;
    }
    setCustomMode(false);
    setDialCode(next);
    // Reagrupamos los dígitos con el formato del país elegido.
    const formatted = formatLocalDigits(next, localNumber);
    setLocalNumber(formatted);
    emit(next, formatted);
  }

  function handleCustomDigitsChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    setCustomDigits(digits);
    emit(digits ? `+${digits}` : "", localNumber);
  }

  function handleLocalChange(raw: string) {
    const trimmed = raw.trimStart();

    // Pegar (o escribir) un número internacional: "+58 414…", "0057 300…".
    if (/^(\+|00)/.test(trimmed)) {
      const normalized = trimmed.startsWith("00")
        ? `+${trimmed.slice(2)}`
        : trimmed;
      const compact = normalized.replace(/[\s\-().]/g, "");
      const digits = compact.replace(/\D/g, "");

      // 1. Prefijo conocido: lo aplicamos en cuanto esté completo (+57, +58, +593…).
      const known = DIAL_CODES_BY_LENGTH.find((item) =>
        compact.startsWith(item.dial)
      );
      if (known) {
        const rest = formatLocalDigits(
          known.dial,
          compact.slice(known.dial.length)
        );
        setCustomMode(false);
        setDialCode(known.dial);
        setLocalNumber(rest);
        emit(known.dial, rest);
        return;
      }

      // 2. Prefijo desconocido ya completo: modo "Otro" con código personalizado.
      if (/[\s\-().]/.test(normalized) || digits.length > 5) {
        const parsed = parsePhone(normalized);
        if (parsed.isCustom) {
          setCustomMode(true);
          setCustomDigits(parsed.dialCode.replace(/\D/g, ""));
        } else {
          setCustomMode(false);
          setDialCode(parsed.dialCode);
        }
        setLocalNumber(parsed.localNumber);
        emit(parsed.dialCode, parsed.localNumber);
        return;
      }

      // 3. Todavía escribiendo el prefijo: conservamos el texto tal cual.
      setLocalNumber(raw);
      emit(digits.length === 0 ? "" : activeDial, digits.length === 0 ? "" : raw);
      return;
    }

    setLocalNumber(raw.replace(/^\s+/, ""));
    emit(activeDial, raw.replace(/^\s+/, ""));
  }

  return (
    <div className={groupCls}>
      <select
        aria-label="Código de país"
        value={customMode ? CUSTOM_VALUE : dialCode}
        onChange={(event) => handleCountryChange(event.target.value)}
        disabled={disabled}
        className={selectCls}
      >
        {COUNTRY_DIAL_CODES.map((item) => (
          <option key={item.code} value={item.dial}>
            {`${item.flag} ${item.dial} ${item.name}`}
          </option>
        ))}
        <option value={CUSTOM_VALUE}>🌐 Otro</option>
      </select>

      {customMode && (
        <div className="flex shrink-0 items-stretch">
          <span className="grid place-items-center pl-2.5 pr-0.5 text-sm font-semibold text-stone-400 dark:text-stone-500">
            +
          </span>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Código de país personalizado"
            value={customDigits}
            onChange={(event) => handleCustomDigitsChange(event.target.value)}
            disabled={disabled}
            maxLength={4}
            placeholder="XXX"
            className={customCodeCls}
          />
        </div>
      )}

      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        aria-label="Número de teléfono"
        value={localNumber}
        onChange={(event) => handleLocalChange(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        className={localInputCls}
      />
    </div>
  );
}
