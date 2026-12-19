import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Fingerprint,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
} from "lucide-react";
import type {
  PasskeyItem,
  SecurityEvent,
  SecurityStatus,
} from "../../shared/types";
import { api } from "../lib/api";
import { btnDanger, btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { ErrorBanner, Field, SkeletonCard } from "../components/primitives";
import { ConfirmDialog, Modal } from "./Modal";
import { useToast } from "../lib/toast";
import {
  isWebAuthnSupported,
  registerPasskeyOnDevice,
} from "../lib/webauthn";

const EVENT_META: Record<
  string,
  { label: string; badge: string; dot: string }
> = {
  login_success: {
    label: "Inicio de sesión",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    dot: "bg-emerald-500",
  },
  login_failed: {
    label: "Intento fallido",
    badge:
      "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    dot: "bg-rose-500",
  },
  logout_all: {
    label: "Sesiones revocadas",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    dot: "bg-amber-500",
  },
  totp_enabled: {
    label: "2FA activado",
    badge:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
    dot: "bg-emerald-500",
  },
  totp_disabled: {
    label: "2FA desactivado",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    dot: "bg-amber-500",
  },
  passkey_added: {
    label: "Passkey añadida",
    badge:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
    dot: "bg-amber-500",
  },
  passkey_removed: {
    label: "Passkey eliminada",
    badge:
      "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25",
    dot: "bg-rose-500",
  },
  export_json: {
    label: "Respaldo JSON",
    badge:
      "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25",
    dot: "bg-indigo-500",
  },
  export_markdown: {
    label: "Respaldo Markdown",
    badge:
      "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/25",
    dot: "bg-violet-500",
  },
};

function suggestPasskeyName(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  return "Este dispositivo";
}

function passkeyErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "NotAllowedError") {
      return "Registro de Passkey cancelado o no autorizado";
    }
    if (err.name === "InvalidStateError") {
      return "Esta Passkey ya está registrada en este dispositivo";
    }
    if (err.name === "SecurityError") {
      return "Este dominio no está autorizado para usar Passkeys";
    }
    if (err.message) return err.message;
  }
  return "No se pudo registrar la Passkey";
}

function eventMeta(type: string) {
  return (
    EVENT_META[type] ?? {
      label: type.replace(/_/g, " "),
      badge:
        "bg-stone-100 text-stone-600 ring-stone-200 dark:bg-white/[0.08] dark:text-stone-300 dark:ring-white/[0.12]",
      dot: "bg-stone-400",
    }
  );
}

function formatSecret(secret: string): string {
  const clean = secret.replace(/\s+/g, "").toUpperCase();
  const blocks = clean.match(/.{1,4}/g);
  return blocks ? blocks.join(" ") : clean;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat("es-ES", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return value;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Se intenta el método clásico justo abajo */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function SecurityModal({
  onClose,
  onLoggedOutAll,
}: {
  onClose: () => void;
  onLoggedOutAll: () => void;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [busy, setBusy] = useState<
    "setup" | "enable" | "disable" | "logoutAll" | null
  >(null);

  const [setup, setSetup] = useState<{
    secret: string;
    otpauth_uri: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const [disabling, setDisabling] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const [showAllEvents, setShowAllEvents] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [passkeyName, setPasskeyName] = useState(() => suggestPasskeyName());
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [deletingPasskey, setDeletingPasskey] = useState<PasskeyItem | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [result, passkeyResult] = await Promise.all([
          api.getSecurityStatus(),
          api.getPasskeys().catch(() => ({ passkeys: [] as PasskeyItem[] })),
        ]);
        if (!cancelled) {
          setStatus(result);
          setPasskeys(passkeyResult.passkeys);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar el estado de seguridad"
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
  }, [reloadToken]);

  const recentEvents = status?.recent_events ?? [];
  const visibleEvents = useMemo(
    () => (showAllEvents ? recentEvents.slice(0, 25) : recentEvents.slice(0, 10)),
    [recentEvents, showAllEvents]
  );

  async function reloadStatus() {
    try {
      const result = await api.getSecurityStatus();
      setStatus(result);
    } catch {
      setReloadToken((token) => token + 1);
    }
  }

  async function handleCopy(successMessage: string, text: string) {
    const ok = await copyText(text);
    if (ok) toast.success(successMessage);
    else toast.error("No se pudo copiar al portapapeles");
  }

  async function startSetup() {
    if (busy) return;
    setBusy("setup");
    setError(null);
    try {
      const result = await api.setupTotp();
      setSetup(result);
      setCode("");
      setRecoveryCodes(null);
      setDisabling(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo iniciar el 2FA";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function enableTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy("enable");
    setError(null);
    try {
      const result = await api.enableTotp(code);
      setRecoveryCodes(result.recovery_codes);
      setSetup(null);
      setCode("");
      toast.success("2FA activado");
      await reloadStatus();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo activar el 2FA";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function disableTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!disableCode.trim()) {
      setError("Ingresa tu código 2FA o un código de respaldo.");
      return;
    }
    setBusy("disable");
    setError(null);
    try {
      await api.disableTotp(disablePassword, disableCode.trim());
      toast.success("2FA desactivado");
      setDisabling(false);
      setDisablePassword("");
      setDisableCode("");
      setRecoveryCodes(null);
      await reloadStatus();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo desactivar el 2FA";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function logoutAll() {
    await api.logoutAll();
    toast.success("Se cerraron todas las sesiones");
    onLoggedOutAll();
  }

  async function addPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passkeyBusy) return;
    setPasskeyError(null);
    setPasskeyBusy(true);
    try {
      const result = await registerPasskeyOnDevice(passkeyName);
      setPasskeys((current) => [
        result.passkey,
        ...current.filter((item) => item.id !== result.passkey.id),
      ]);
      toast.success(`Passkey «${result.passkey.name}» añadida`);
      setPasskeyName(suggestPasskeyName());
      void reloadStatus();
    } catch (err) {
      const message = passkeyErrorMessage(err);
      setPasskeyError(message);
      toast.error(message);
    } finally {
      setPasskeyBusy(false);
    }
  }

  async function removePasskey() {
    if (!deletingPasskey) return;
    const target = deletingPasskey;
    try {
      await api.deletePasskey(target.id);
      setPasskeys((current) =>
        current.filter((item) => item.id !== target.id)
      );
      toast.success(`Passkey «${target.name}» eliminada`);
      setDeletingPasskey(null);
      void reloadStatus();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo eliminar la Passkey";
      toast.error(message);
      throw err instanceof Error ? err : new Error(message);
    }
  }

  const totpEnabled = Boolean(status?.totp_enabled);
  const webAuthnSupported = isWebAuthnSupported();

  return (
    <>
      <Modal
        title="Seguridad"
        subtitle="Protege tu cuenta y revisa quién ha entrado"
        size="lg"
        onClose={onClose}
        footer={
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Cerrar
            </button>
          </div>
        }
      >
        {loading && !status ? (
          <div className="space-y-3">
            <SkeletonCard className="h-24" />
            <SkeletonCard className="h-20" />
            <SkeletonCard className="h-40" />
          </div>
        ) : !status ? (
          <ErrorBanner
            message={error ?? "No se pudo cargar el estado de seguridad"}
            onRetry={() => setReloadToken((token) => token + 1)}
          />
        ) : (
          <div className="space-y-4">
            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                {error}
              </p>
            )}

            {!status.auth_enabled && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/25">
                La contraseña de acceso no está configurada en este entorno
                (desarrollo local).
              </p>
            )}

            {/* ---------- 1. Verificación en dos pasos ---------- */}
            <section className="rounded-2xl border border-stone-200/80 bg-white/70 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <div className="flex items-start gap-3">
                <span
                  className={cx(
                    "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                    totpEnabled
                      ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-stone-100 text-stone-500 dark:bg-white/[0.08] dark:text-stone-400"
                  )}
                >
                  {totpEnabled ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : (
                    <ShieldOff className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-[13px] font-bold text-stone-900 dark:text-[#F5F2ED]">
                      Verificación en dos pasos
                    </h3>
                    {totpEnabled ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
                        <CheckCircle2 className="h-3 w-3" />
                        Activo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500 ring-1 ring-inset ring-stone-200 dark:bg-white/[0.08] dark:text-stone-400 dark:ring-white/[0.12]">
                        Inactivo
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                    {totpEnabled
                      ? `Se pedirá tu contraseña y un código de 6 dígitos al iniciar sesión. Te quedan ${
                          status.recovery_codes_remaining
                        } ${
                          status.recovery_codes_remaining === 1
                            ? "código de respaldo"
                            : "códigos de respaldo"
                        }.`
                      : "Añade un segundo factor con una app autenticadora. Aunque alguien descubra tu contraseña, no podrá entrar sin el código."}
                  </p>
                </div>
              </div>

              {recoveryCodes && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-400/30 dark:bg-amber-500/10">
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Guarda tus códigos de respaldo
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-amber-800/90 dark:text-amber-200/90">
                    Son de un solo uso y solo se muestran esta vez. Cada uno te
                    permite entrar si pierdes el teléfono.
                  </p>
                  <ul className="mt-2 grid grid-cols-2 gap-1.5">
                    {recoveryCodes.map((item) => (
                      <li
                        key={item}
                        className="rounded-lg bg-white/90 px-2 py-1 text-center font-mono text-[12px] font-semibold tracking-wider text-stone-800 ring-1 ring-inset ring-amber-200 dark:bg-black/25 dark:text-stone-100 dark:ring-amber-400/20"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          "Códigos copiados",
                          recoveryCodes.join("\n")
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-amber-700 dark:bg-amber-500 dark:text-stone-900 dark:hover:bg-amber-400"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      Copiar todos los códigos
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecoveryCodes(null)}
                      className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-500/15"
                    >
                      Ya los guardé
                    </button>
                  </div>
                </div>
              )}

              {totpEnabled ? (
                <div className="mt-3">
                  {!disabling ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDisabling(true);
                        setError(null);
                      }}
                      className={cx(
                        btnSecondary,
                        "w-full justify-center border-rose-200 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300 dark:hover:bg-rose-500/10"
                      )}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Desactivar 2FA
                    </button>
                  ) : (
                    <form
                      onSubmit={disableTotp}
                      className="space-y-2 rounded-xl border border-dashed border-rose-200 bg-rose-50/50 p-3 dark:border-rose-400/25 dark:bg-rose-500/[0.06]"
                    >
                      <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                        Confirma para desactivar el segundo factor
                      </p>
                      <Field label="Contraseña actual">
                        <input
                          type="password"
                          value={disablePassword}
                          onChange={(event) =>
                            setDisablePassword(event.target.value)
                          }
                          className={cx(inputCls, "py-1.5 text-xs")}
                          autoComplete="current-password"
                          placeholder="Tu contraseña"
                        />
                      </Field>
                      <Field
                        label="Código 2FA o de respaldo"
                        hint="El de 6 dígitos de tu app o uno de tus códigos de respaldo."
                      >
                        <input
                          value={disableCode}
                          onChange={(event) =>
                            setDisableCode(event.target.value)
                          }
                          className={cx(inputCls, "py-1.5 text-xs")}
                          autoComplete="one-time-code"
                          placeholder="123456"
                        />
                      </Field>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={busy === "disable"}
                          className={cx(btnDanger, "flex-1 py-1.5 text-xs")}
                        >
                          {busy === "disable" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldOff className="h-3.5 w-3.5" />
                          )}
                          Desactivar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDisabling(false);
                            setDisablePassword("");
                            setDisableCode("");
                          }}
                          className={cx(btnSecondary, "px-3 py-1.5 text-xs")}
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : setup ? (
                <div className="mt-3 space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3 dark:border-white/[0.1] dark:bg-white/[0.04]">
                  <p className="text-[11px] leading-4 text-stone-600 dark:text-stone-300">
                    Abre <strong>Google Authenticator</strong>,{" "}
                    <strong>1Password</strong>, <strong>Bitwarden</strong> o{" "}
                    <strong>Authy</strong> → «Añadir clave manual» (o «Introducir
                    clave de configuración») y pega esta clave:
                  </p>

                  <div className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-inset ring-stone-200 dark:bg-[#211F1C] dark:ring-white/[0.1]">
                    <p className="break-all font-mono text-[12px] font-semibold leading-5 tracking-[0.14em] text-stone-800 dark:text-stone-100">
                      {formatSecret(setup.secret)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy("Clave copiada", setup.secret)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Copiar clave
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy("Enlace copiado", setup.otpauth_uri)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 transition hover:bg-stone-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Copiar enlace
                    </button>
                  </div>

                  <form
                    onSubmit={enableTotp}
                    className="flex flex-col gap-2 border-t border-stone-200/70 pt-3 dark:border-white/[0.08] sm:flex-row sm:items-end"
                  >
                    <Field
                      label="Código de 6 dígitos"
                      className="min-w-0 flex-1"
                      hint="El que muestra la app al escanear la clave."
                    >
                      <input
                        value={code}
                        onChange={(event) =>
                          setCode(
                            event.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                        className={cx(
                          inputCls,
                          "py-1.5 text-center font-mono text-[15px] tracking-[0.35em]"
                        )}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="000000"
                        aria-label="Código de verificación de 6 dígitos"
                        autoFocus
                      />
                    </Field>
                    <button
                      type="submit"
                      disabled={code.length !== 6 || busy === "enable"}
                      className={cx(btnPrimary, "shrink-0 py-2 text-xs")}
                    >
                      {busy === "enable" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Verificar y activar
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={() => {
                      setSetup(null);
                      setCode("");
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-stone-500 transition hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  >
                    Cancelar activación
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void startSetup()}
                  disabled={busy === "setup"}
                  className={cx(btnPrimary, "mt-3 w-full justify-center py-1.5 text-xs")}
                >
                  {busy === "setup" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Smartphone className="h-3.5 w-3.5" />
                  )}
                  Activar 2FA
                </button>
              )}
            </section>

            {/* ---------- 2. Llaves de acceso (Passkeys) ---------- */}
            <section className="rounded-2xl border border-stone-200/80 bg-[#FBF9F6] p-3.5 dark:border-white/[0.08] dark:bg-[#211F1C]">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <Fingerprint className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-[13px] font-bold text-stone-900 dark:text-[#F5F2ED]">
                      Llaves de acceso (Passkeys)
                    </h3>
                    <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-500 ring-1 ring-inset ring-stone-200 dark:bg-white/[0.08] dark:text-stone-300 dark:ring-white/[0.12]">
                      {passkeys.length}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                    Entra con Face ID, huella o Windows Hello sin escribir
                    contraseña ni código 2FA.
                  </p>
                </div>
              </div>

              {passkeys.length > 0 ? (
                <ul className="mt-3 space-y-1.5">
                  {passkeys.map((passkey) => (
                    <li
                      key={passkey.id}
                      className="flex items-start gap-2.5 rounded-xl border border-stone-200/80 bg-white/90 px-2.5 py-2 dark:border-white/[0.08] dark:bg-[#2A2723]/70"
                    >
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-500 dark:bg-white/[0.06] dark:text-stone-300">
                        <KeyRound className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-bold text-stone-800 dark:text-[#F5F2ED]">
                          {passkey.name}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-500 dark:text-stone-400">
                          <span className="tabular-nums">
                            Creada {formatDateTime(passkey.created_at)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {passkey.last_used_at
                              ? `Último uso ${formatDateTime(passkey.last_used_at)}`
                              : "Sin uso aún"}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDeletingPasskey(passkey)}
                        aria-label={`Eliminar Passkey ${passkey.name}`}
                        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-stone-200 px-3 py-3 text-center text-[11px] text-stone-400 dark:border-white/[0.1] dark:text-stone-500">
                  Aún no tienes Passkeys registradas.
                </p>
              )}

              {passkeyError && (
                <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  {passkeyError}
                </p>
              )}

              <form
                onSubmit={addPasskey}
                className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
              >
                <Field
                  label="Nombre del dispositivo"
                  className="min-w-0 flex-1"
                  hint="Para reconocerlo después."
                >
                  <input
                    value={passkeyName}
                    onChange={(event) => {
                      setPasskeyName(event.target.value);
                      if (passkeyError) setPasskeyError(null);
                    }}
                    disabled={!webAuthnSupported || passkeyBusy}
                    className={cx(inputCls, "py-1.5 text-xs")}
                    placeholder="Este dispositivo"
                    maxLength={60}
                    autoComplete="off"
                    aria-label="Nombre del dispositivo para la nueva Passkey"
                  />
                </Field>
                <button
                  type="submit"
                  disabled={!webAuthnSupported || passkeyBusy}
                  className={cx(btnPrimary, "shrink-0 py-2 text-xs")}
                >
                  {passkeyBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Añadir Passkey
                </button>
              </form>

              {!webAuthnSupported && (
                <p className="mt-2 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-2 text-[11px] leading-4 text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200">
                  Este navegador o dispositivo no soporta Passkeys (WebAuthn).
                  Prueba con un navegador actualizado en un dispositivo
                  compatible.
                </p>
              )}
            </section>

            {/* ---------- 3. Sesiones ---------- */}
            <section className="rounded-2xl border border-stone-200/80 bg-white/70 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300">
                  <Lock className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-[13px] font-bold text-stone-900 dark:text-[#F5F2ED]">
                      Sesiones activas
                    </h3>
                    <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500 ring-1 ring-inset ring-stone-200 dark:bg-white/[0.08] dark:text-stone-300 dark:ring-white/[0.12]">
                      v{status.session_version}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                    Cada dispositivo con sesión iniciada queda dentro durante{" "}
                    <strong className="font-semibold text-stone-600 dark:text-stone-300">
                      {status.session_ttl_days} días
                    </strong>
                    . Si perdiste un dispositivo o quieres cerrar todo, revoca
                    aquí todas las sesiones a la vez.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLogoutAll(true)}
                className={cx(
                  btnSecondary,
                  "mt-3 w-full justify-center border-rose-200 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-400/25 dark:text-rose-300 dark:hover:bg-rose-500/10"
                )}
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar sesión en todos los dispositivos
              </button>
            </section>

            {/* ---------- 4. Actividad reciente ---------- */}
            <section className="rounded-2xl border border-stone-200/80 bg-white/70 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                  <ShieldAlert className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[13px] font-bold text-stone-900 dark:text-[#F5F2ED]">
                    Actividad reciente
                  </h3>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Inicios de sesión, intentos fallidos y respaldos.
                  </p>
                </div>
              </div>

              {recentEvents.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-stone-200 px-3 py-4 text-center text-[11px] text-stone-400 dark:border-white/[0.1] dark:text-stone-500">
                  Todavía no hay eventos de seguridad registrados.
                </p>
              ) : (
                <>
                  <ul className="mt-3 space-y-1.5">
                    {visibleEvents.map((event) => (
                      <SecurityEventRow key={event.id} event={event} />
                    ))}
                  </ul>
                  {recentEvents.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowAllEvents((value) => !value)}
                      className="mt-2 w-full rounded-lg py-1.5 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
                    >
                      {showAllEvents
                        ? "Ver menos"
                        : `Ver los ${Math.min(recentEvents.length, 25)}`}
                    </button>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </Modal>

      {deletingPasskey && (
        <ConfirmDialog
          title="Eliminar Passkey"
          confirmLabel="Eliminar Passkey"
          description={
            <>
              Vas a eliminar la llave de acceso{" "}
              <strong>{deletingPasskey.name}</strong>. Dejarás de poder entrar
              con este dispositivo usando Face ID o huella.
            </>
          }
          onClose={() => setDeletingPasskey(null)}
          onConfirm={removePasskey}
        />
      )}

      {confirmLogoutAll && (
        <ConfirmDialog
          title="Cerrar todas las sesiones"
          confirmLabel="Cerrar todas las sesiones"
          description={
            <>
              Se cerrará la sesión en <strong>todos los dispositivos</strong>,
              incluido este. Tendrás que volver a entrar con tu contraseña
              {status?.totp_enabled ? " y tu código 2FA" : ""}.
            </>
          }
          onClose={() => setConfirmLogoutAll(false)}
          onConfirm={logoutAll}
        />
      )}
    </>
  );
}

function SecurityEventRow({ event }: { event: SecurityEvent }) {
  const meta = eventMeta(event.event_type);
  return (
    <li className="flex items-start gap-2.5 rounded-xl bg-stone-50/80 px-2.5 py-2 dark:bg-white/[0.04]">
      <span
        className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cx(
              "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset",
              meta.badge
            )}
          >
            {meta.label}
          </span>
          <span className="text-[10px] tabular-nums text-stone-400 dark:text-stone-500">
            {formatDateTime(event.created_at)}
          </span>
        </div>
        {event.detail && (
          <p className="mt-0.5 break-words text-[11px] leading-4 text-stone-600 dark:text-stone-300">
            {event.detail}
          </p>
        )}
        {(event.country || event.ip) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-400 dark:text-stone-500">
            {event.country && (
              <span className="inline-flex items-center gap-1">
                <Globe className="h-3 w-3" />
                {event.country}
              </span>
            )}
            {event.ip && <span className="font-mono">{event.ip}</span>}
          </p>
        )}
      </div>
    </li>
  );
}
