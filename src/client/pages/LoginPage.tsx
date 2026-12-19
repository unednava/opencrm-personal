import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Fingerprint,
  HeartHandshake,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";
import { btnPrimary, cardCls, cx, inputCls, labelCls } from "../lib/ui";
import {
  isWebAuthnSupported,
  loginWithPasskeyOnDevice,
} from "../lib/webauthn";

type Step = "password" | "totp";

const RECOVERY_LENGTH = 8;

function passkeyErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "NotAllowedError") {
      return "Acceso con Passkey cancelado o no autorizado";
    }
    if (err.name === "AbortError") {
      return "Acceso con Passkey cancelado. Inténtalo de nuevo.";
    }
    if (err.name === "SecurityError") {
      return "Este dominio no está autorizado para usar Passkeys.";
    }
    if (err.name === "NotSupportedError") {
      return "Este dispositivo no es compatible con Passkeys.";
    }
    if (err.message) return err.message;
  }
  return "No se pudo entrar con Passkey. Inténtalo de nuevo.";
}

/** Formatea "abcd1234" como "ABCD-1234" mientras se escribe. */
function formatRecoveryCode(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, RECOVERY_LENGTH);
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

export function LoginPage({
  onLogin,
  passkeyEnabled = false,
}: {
  onLogin: () => Promise<void>;
  passkeyEnabled?: boolean;
}) {
  const [step, setStep] = useState<Step>("password");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passkeyAvailable = passkeyEnabled && isWebAuthnSupported();

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!password.trim()) {
      setError("Ingresa tu contraseña para continuar.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.login(password);
      if (response.requires_totp) {
        // La contraseña es correcta: pedimos el segundo factor sin olvidarla.
        setStep("totp");
        setTotpCode("");
        setRecoveryCode("");
        setRecoveryMode(false);
        return;
      }
      if (!response.authenticated) {
        setError("No se pudo iniciar sesión. Inténtalo de nuevo.");
        return;
      }
      await onLogin();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo iniciar sesión"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const totpValue = totpCode.replace(/\D/g, "");
    const recoveryValue = recoveryCode.trim();
    if (recoveryMode) {
      if (recoveryValue.replace(/[^A-Za-z0-9]/g, "").length !== RECOVERY_LENGTH) {
        setError("El código de respaldo tiene 8 caracteres (XXXX-XXXX).");
        return;
      }
    } else if (totpValue.length !== 6) {
      setError("El código de verificación tiene 6 dígitos.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.login(
        password,
        recoveryMode ? { recovery_code: recoveryValue } : { totp_code: totpValue }
      );
      if (response.requires_totp || !response.authenticated) {
        setError("Código incorrecto. Revísalo e inténtalo de nuevo.");
        return;
      }
      await onLogin();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo verificar el código"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskeyLogin() {
    if (submitting || passkeyBusy) return;
    setError(null);
    setPasskeyBusy(true);
    try {
      const response = await loginWithPasskeyOnDevice();
      if (!response.authenticated) {
        setError("No se pudo iniciar sesión con Passkey. Inténtalo de nuevo.");
        return;
      }
      await onLogin();
    } catch (err) {
      setError(passkeyErrorMessage(err));
    } finally {
      setPasskeyBusy(false);
    }
  }

  function backToPassword() {
    setStep("password");
    setTotpCode("");
    setRecoveryCode("");
    setRecoveryMode(false);
    setError(null);
  }

  function toggleRecoveryMode() {
    setRecoveryMode((current) => !current);
    setError(null);
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#FBF9F6] dark:bg-[#161513] px-4 py-10">
      <span className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-indigo-200/40 blur-3xl" />
      <span className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-violet-200/40 blur-3xl" />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid h-14 w-14 place-items-center rounded-3xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-200">
            <HeartHandshake className="h-7 w-7" />
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
            CRM Personal
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Tu círculo, protegido y en orden.
          </p>
        </div>

        <div className={cx(cardCls, "p-5 shadow-lg shadow-stone-200/60")}>
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-stone-700 dark:text-stone-200">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              {step === "password" ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
            </span>
            {step === "password" ? "Acceso privado" : "Verificación en dos pasos"}
          </div>

          {step === "password" ? (
            <div className="space-y-4">
            <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
              <div className="block">
                <label htmlFor="login-password" className={labelCls}>
                  Contraseña
                </label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (error) setError(null);
                    }}
                    className={cx(
                      inputCls,
                      "pl-9 pr-10",
                      error && "border-rose-300 focus:border-rose-400"
                    )}
                    placeholder="Tu contraseña"
                    autoComplete="current-password"
                    autoFocus
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-[#2A2723] dark:hover:text-stone-300"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  id="login-error"
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || passkeyBusy}
                className={cx(btnPrimary, "w-full py-2.5")}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LockKeyhole className="h-4 w-4" />
                )}
                {submitting ? "Entrando…" : "Entrar"}
              </button>
            </form>

            {passkeyAvailable && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500">
                  <span className="h-px flex-1 bg-stone-200/80 dark:bg-white/[0.08]" />
                  o bien
                  <span className="h-px flex-1 bg-stone-200/80 dark:bg-white/[0.08]" />
                </div>
                <button
                  type="button"
                  onClick={() => void handlePasskeyLogin()}
                  disabled={submitting || passkeyBusy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200/90 bg-[#FBF9F6] px-4 py-2.5 text-sm font-semibold text-stone-800 shadow-sm transition hover:border-stone-300 hover:bg-white active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-300 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-[#F5F2ED] dark:hover:border-white/[0.16] dark:hover:bg-[#34302B] dark:focus-visible:ring-white/20"
                >
                  {passkeyBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Fingerprint className="h-4 w-4 text-stone-500 dark:text-stone-300" />
                  )}
                  {passkeyBusy
                    ? "Verificando…"
                    : "Entrar con Passkey (Face ID / Huella)"}
                </button>
                <p className="text-center text-[11px] leading-4 text-stone-400 dark:text-stone-500">
                  Usa la huella, Face ID o Windows Hello de este dispositivo.
                </p>
              </div>
            )}
            </div>
          ) : (
            <form onSubmit={handleCodeSubmit} className="space-y-4" noValidate>
              <p className="text-xs leading-5 text-stone-500 dark:text-stone-400">
                {recoveryMode
                  ? "Escribe uno de los códigos de respaldo que guardaste al activar el 2FA. Cada código sirve una sola vez."
                  : "Abre tu app autenticadora (Google Authenticator, 1Password, Bitwarden o Authy) y escribe el código de 6 dígitos."}
              </p>

              {recoveryMode ? (
                <div className="block">
                  <label htmlFor="login-recovery" className={labelCls}>
                    Código de respaldo
                  </label>
                  <input
                    id="login-recovery"
                    value={recoveryCode}
                    onChange={(event) => {
                      setRecoveryCode(formatRecoveryCode(event.target.value));
                      if (error) setError(null);
                    }}
                    className={cx(
                      inputCls,
                      "text-center font-mono text-base uppercase tracking-[0.2em]",
                      error && "border-rose-300 focus:border-rose-400"
                    )}
                    placeholder="XXXX-XXXX"
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={RECOVERY_LENGTH + 1}
                    autoFocus
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                  />
                </div>
              ) : (
                <div className="block">
                  <label htmlFor="login-totp" className={labelCls}>
                    Código de verificación
                  </label>
                  <input
                    id="login-totp"
                    value={totpCode}
                    onChange={(event) => {
                      setTotpCode(
                        event.target.value.replace(/\D/g, "").slice(0, 6)
                      );
                      if (error) setError(null);
                    }}
                    className={cx(
                      inputCls,
                      "text-center font-mono text-lg tracking-[0.4em]",
                      error && "border-rose-300 focus:border-rose-400"
                    )}
                    placeholder="000000"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                  />
                </div>
              )}

              {error && (
                <p
                  id="login-error"
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={cx(btnPrimary, "w-full py-2.5")}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {submitting ? "Verificando…" : "Verificar y entrar"}
              </button>

              <div className="flex flex-col items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={toggleRecoveryMode}
                  className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                  {recoveryMode
                    ? "Usar código de 6 dígitos"
                    : "Usar código de respaldo"}
                </button>
                <button
                  type="button"
                  onClick={backToPassword}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-400 transition hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Volver a la contraseña
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="mt-4 text-center text-[11px] leading-5 text-stone-400">
          La sesión se guarda de forma segura en este navegador. Tus datos se
          quedan en tu cuenta de Cloudflare.
        </p>
      </div>
    </div>
  );
}
