import type { Hono } from "hono";
import type {
  AuthStatus,
  PasskeyItem,
  SecurityEvent,
  SecurityStatus,
} from "../shared/types";
import {
  bumpSessionVersion,
  checkLoginRateLimit,
  clearFailedLogins,
  clearSessionCookie,
  clearTotpLoginStepMemory,
  consumeTotpLoginStep,
  createSessionToken,
  getClientCountry,
  getClientIp,
  getSecurityState,
  isApiTokenConfigured,
  isPasswordConfigured,
  isWebAuthenticated,
  recordFailedLogin,
  recordSecurityEvent,
  SESSION_TTL_SECONDS,
  setSessionCookie,
  timingSafeEqualString,
  type AuthEnv,
} from "./auth";
import type { WorkersAiBinding } from "./capture";
import {
  decryptSecretAtRest,
  encryptSecretAtRest,
  findMatchingRecoveryCodeIndex,
  hmacRecoveryCode,
} from "./crypto";
import {
  buildOtpAuthUri,
  generateBase32Secret,
  generateRecoveryCodes,
  verifyTotpCode,
  verifyTotpCodeWithStep,
} from "./totp";
import {
  parseJsonBody,
  passkeyLoginVerifySchema,
  passkeyRegisterVerifySchema,
} from "./validation";
import {
  bytesToBase64Url,
  generateWebAuthnChallenge,
  importPasskeySpki,
  resolveRpFromRequest,
  SUPPORTED_WEBAUTHN_ALGS,
  verifyClientDataAndRp,
  verifyPasskeyAssertion,
} from "./webauthn";

const PASSKEY_CHALLENGE_TTL_MS = 5 * 60 * 1000;

interface RawPasskeyRow {
  id: string;
  name: string;
  public_key_spki: string;
  algorithm: number;
  counter: number;
  transports_json: string | null;
  created_at: string;
  last_used_at: string | null;
}

function parseTransports(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    return [];
  }
}

async function countRegisteredPasskeys(db: D1Database): Promise<number> {
  try {
    const row = await db
      .prepare("SELECT COUNT(*) AS count FROM passkeys")
      .first<{ count: number }>();
    return Number(row?.count ?? 0);
  } catch {
    return 0;
  }
}

async function createWebAuthnChallenge(
  db: D1Database,
  kind: "register" | "login"
): Promise<string> {
  const now = Date.now();
  const challenge = generateWebAuthnChallenge();
  await db
    .prepare("DELETE FROM webauthn_challenges WHERE expires_at < ?")
    .bind(new Date(now).toISOString())
    .run();
  await db
    .prepare(
      `INSERT INTO webauthn_challenges (id, challenge, kind, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(
      crypto.randomUUID(),
      challenge,
      kind,
      new Date(now + PASSKEY_CHALLENGE_TTL_MS).toISOString(),
      new Date(now).toISOString()
    )
    .run();
  return challenge;
}

async function consumeWebAuthnChallenge(
  db: D1Database,
  challenge: string,
  kind: "register" | "login"
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT id FROM webauthn_challenges
       WHERE challenge = ? AND kind = ? AND expires_at >= ?
       LIMIT 1`
    )
    .bind(challenge, kind, nowIso)
    .first<{ id: string }>();
  if (!row) return false;
  const del = await db
    .prepare("DELETE FROM webauthn_challenges WHERE id = ?")
    .bind(row.id)
    .run();
  return Number(del.meta.changes ?? 0) > 0;
}

export interface SecurityRoutesEnv extends AuthEnv {
  DB: D1Database;
  AI?: WorkersAiBinding;
}

export function registerSecurityRoutes<E extends SecurityRoutesEnv>(
  app: Hono<{ Bindings: E }>
): void {
  app.get("/api/auth/status", async (c) => {
    const authEnabled = isPasswordConfigured(c.env);
    const authenticated = await isWebAuthenticated(c, c.env);
    const sec = await getSecurityState(c.env.DB);
    const passkeyCount = await countRegisteredPasskeys(c.env.DB);
    const payload: AuthStatus = {
      auth_enabled: authEnabled,
      authenticated,
      mcp_token_configured: isApiTokenConfigured(c.env),
      ai_enabled: Boolean(c.env.AI),
      totp_enabled: sec.totp_enabled === 1 && Boolean(sec.totp_secret),
      passkey_enabled: passkeyCount > 0,
    };
    return c.json(payload);
  });

  app.post("/api/auth/login", async (c) => {
    if (!isPasswordConfigured(c.env)) {
      return c.json({ authenticated: true, auth_enabled: false });
    }
    const ip = getClientIp(c);
    const country = getClientCountry(c);
    const limit = await checkLoginRateLimit(c.env.DB, ip);
    if (!limit.allowed) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
      c.header("Retry-After", String(limit.retryAfterSeconds));
      return c.json(
        {
          error: `Demasiados intentos fallidos. Intenta de nuevo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
          retry_after_seconds: limit.retryAfterSeconds,
        },
        429
      );
    }

    const body = await c.req.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    const totpCode =
      typeof body?.totp_code === "string" ? body.totp_code.trim() : "";
    const recoveryCode =
      typeof body?.recovery_code === "string" ? body.recovery_code.trim() : "";

    if (!password) {
      return c.json({ error: "Ingresa tu contraseña" }, 400);
    }
    const valid = await timingSafeEqualString(
      password,
      c.env.APP_PASSWORD!.trim()
    );
    if (!valid) {
      await recordFailedLogin(c.env.DB, ip);
      await recordSecurityEvent(
        c.env.DB,
        "login_failed",
        ip,
        country,
        "Contraseña incorrecta"
      );
      return c.json({ error: "Contraseña incorrecta" }, 401);
    }

    const sec = await getSecurityState(c.env.DB);
    const totpActive = sec.totp_enabled === 1 && Boolean(sec.totp_secret);
    if (totpActive && sec.totp_secret) {
      if (!totpCode && !recoveryCode) {
        return c.json({
          authenticated: false,
          auth_enabled: true,
          requires_totp: true,
        });
      }

      const plainTotpSecret = await decryptSecretAtRest(sec.totp_secret, c.env);
      if (!plainTotpSecret) {
        return c.json(
          {
            error: "No se pudo verificar la clave 2FA del servidor",
            requires_totp: true,
          },
          500
        );
      }

      let secondFactorOk = false;
      let replayBlocked = false;

      if (totpCode) {
        const verified = await verifyTotpCodeWithStep(
          plainTotpSecret,
          totpCode
        );
        if (verified.valid && verified.matchedStep !== null) {
          const fresh = await consumeTotpLoginStep(
            c.env.DB,
            verified.matchedStep,
            sec.last_totp_step
          );
          if (fresh) {
            secondFactorOk = true;
          } else {
            replayBlocked = true;
          }
        }
      } else if (recoveryCode && sec.recovery_hashes) {
        try {
          const stored: string[] = JSON.parse(sec.recovery_hashes);
          const matchIndex = await findMatchingRecoveryCodeIndex(
            recoveryCode,
            stored,
            c.env
          );
          if (matchIndex !== -1) {
            secondFactorOk = true;
            const remaining = stored.filter((_, i) => i !== matchIndex);
            await c.env.DB.prepare(
              "UPDATE security_state SET recovery_hashes = ?, updated_at = ? WHERE id = 1"
            )
              .bind(JSON.stringify(remaining), new Date().toISOString())
              .run();
          }
        } catch {
          secondFactorOk = false;
        }
      }

      if (!secondFactorOk) {
        await recordFailedLogin(c.env.DB, ip);
        await recordSecurityEvent(
          c.env.DB,
          "login_failed",
          ip,
          country,
          replayBlocked
            ? "Código 2FA reutilizado bloqueado"
            : "Código 2FA o de respaldo inválido"
        );
        return c.json(
          {
            error: replayBlocked
              ? "Este código 2FA ya fue utilizado. Espera al siguiente código de tu app."
              : "Código de verificación incorrecto",
            requires_totp: true,
          },
          401
        );
      }
    }

    await clearFailedLogins(c.env.DB, ip);
    const token = await createSessionToken(c.env, sec.session_version);
    setSessionCookie(c, token);
    await recordSecurityEvent(
      c.env.DB,
      "login_success",
      ip,
      country,
      totpActive ? "Contraseña + 2FA" : "Contraseña"
    );
    return c.json({ authenticated: true, auth_enabled: true });
  });

  app.post("/api/auth/logout", async (c) => {
    clearSessionCookie(c);
    return c.json({ authenticated: false });
  });

  app.post("/api/auth/logout-all", async (c) => {
    const nextVersion = await bumpSessionVersion(c.env.DB);
    clearSessionCookie(c);
    await recordSecurityEvent(
      c.env.DB,
      "logout_all",
      getClientIp(c),
      getClientCountry(c),
      `Sesiones revocadas (v${nextVersion})`
    );
    return c.json({ authenticated: false, session_version: nextVersion });
  });

  app.get("/api/security/status", async (c) => {
    const sec = await getSecurityState(c.env.DB);
    let recoveryRemaining = 0;
    if (sec.recovery_hashes) {
      try {
        const parsed = JSON.parse(sec.recovery_hashes);
        if (Array.isArray(parsed)) recoveryRemaining = parsed.length;
      } catch {
        recoveryRemaining = 0;
      }
    }
    const { results: events } = await c.env.DB.prepare(
      "SELECT * FROM security_events ORDER BY created_at DESC LIMIT 25"
    ).all<SecurityEvent>();

    const payload: SecurityStatus = {
      auth_enabled: isPasswordConfigured(c.env),
      totp_enabled: sec.totp_enabled === 1 && Boolean(sec.totp_secret),
      recovery_codes_remaining: recoveryRemaining,
      session_version: sec.session_version,
      session_ttl_days: Math.round(SESSION_TTL_SECONDS / 86400),
      recent_events: events,
    };
    return c.json(payload);
  });

  app.post("/api/security/totp/setup", async (c) => {
    const secret = generateBase32Secret(20);
    const encryptedPending = await encryptSecretAtRest(secret, c.env);
    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `INSERT INTO security_state (id, session_version, totp_enabled, totp_pending_secret, updated_at)
       VALUES (1, 1, 0, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         totp_pending_secret = excluded.totp_pending_secret,
         updated_at = excluded.updated_at`
    )
      .bind(encryptedPending, now)
      .run();

    return c.json({
      secret,
      otpauth_uri: buildOtpAuthUri({
        secret,
        issuer: "CRM Personal",
        account: "Personal",
      }),
    });
  });

  app.post("/api/security/totp/enable", async (c) => {
    const body = await c.req.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!code) {
      return c.json(
        { error: "Ingresa el código de 6 dígitos de tu app autenticadora" },
        400
      );
    }
    const sec = await getSecurityState(c.env.DB);
    const plainPending = await decryptSecretAtRest(
      sec.totp_pending_secret,
      c.env
    );
    if (!plainPending) {
      return c.json(
        { error: "Primero inicia la configuración de 2FA para generar la clave" },
        400
      );
    }
    const ok = await verifyTotpCode(plainPending, code);
    if (!ok) {
      return c.json(
        {
          error:
            "Código inválido. Revisa la hora de tu teléfono e inténtalo de nuevo.",
        },
        400
      );
    }

    const recoveryCodes = generateRecoveryCodes(6);
    const hashes = await Promise.all(
      recoveryCodes.map((rc) => hmacRecoveryCode(rc, c.env))
    );
    const encryptedSecret = await encryptSecretAtRest(plainPending, c.env);

    await c.env.DB.prepare(
      `UPDATE security_state
       SET totp_enabled = 1,
           totp_secret = ?,
           totp_pending_secret = NULL,
           recovery_hashes = ?,
           updated_at = ?
       WHERE id = 1`
    )
      .bind(encryptedSecret, JSON.stringify(hashes), new Date().toISOString())
      .run();

    clearTotpLoginStepMemory(c.env.DB);

    await recordSecurityEvent(
      c.env.DB,
      "totp_enabled",
      getClientIp(c),
      getClientCountry(c),
      "2FA activado (cifrado AES-GCM)"
    );

    return c.json({
      enabled: true,
      recovery_codes: recoveryCodes,
    });
  });

  app.post("/api/security/totp/disable", async (c) => {
    const body = await c.req.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    const code = typeof body?.code === "string" ? body.code.trim() : "";

    if (isPasswordConfigured(c.env)) {
      if (!password) {
        return c.json({ error: "Confirma tu contraseña actual" }, 400);
      }
      const validPass = await timingSafeEqualString(
        password,
        c.env.APP_PASSWORD!.trim()
      );
      if (!validPass) {
        return c.json({ error: "Contraseña incorrecta" }, 401);
      }
    }

    const sec = await getSecurityState(c.env.DB);
    if (sec.totp_enabled === 1 && sec.totp_secret) {
      if (!code) {
        return c.json(
          { error: "Ingresa tu código 2FA actual o un código de respaldo" },
          400
        );
      }
      const plainSecret = await decryptSecretAtRest(sec.totp_secret, c.env);
      let validSecond = plainSecret
        ? await verifyTotpCode(plainSecret, code)
        : false;
      if (!validSecond && sec.recovery_hashes) {
        try {
          const stored: string[] = JSON.parse(sec.recovery_hashes);
          const idx = await findMatchingRecoveryCodeIndex(code, stored, c.env);
          validSecond = idx !== -1;
        } catch {
          validSecond = false;
        }
      }
      if (!validSecond) {
        return c.json({ error: "Código de verificación incorrecto" }, 401);
      }
    }

    await c.env.DB.prepare(
      `UPDATE security_state
       SET totp_enabled = 0,
           totp_secret = NULL,
           totp_pending_secret = NULL,
           recovery_hashes = NULL,
           updated_at = ?
       WHERE id = 1`
    )
      .bind(new Date().toISOString())
      .run();

    clearTotpLoginStepMemory(c.env.DB);
    try {
      await c.env.DB.prepare(
        "UPDATE security_state SET last_totp_step = NULL WHERE id = 1"
      ).run();
    } catch {
      // Columna opcional en esquemas legados.
    }

    await recordSecurityEvent(
      c.env.DB,
      "totp_disabled",
      getClientIp(c),
      getClientCountry(c),
      "2FA desactivado"
    );

    return c.json({ enabled: false });
  });

  // ---------- Passkeys (WebAuthn: Face ID / Touch ID / Windows Hello) ----------

  app.get("/api/security/passkeys", async (c) => {
    try {
      const { results } = await c.env.DB.prepare(
        `SELECT id, name, algorithm, transports_json, created_at, last_used_at
         FROM passkeys
         ORDER BY created_at DESC`
      ).all<Omit<RawPasskeyRow, "public_key_spki" | "counter">>();
      const passkeys: PasskeyItem[] = results.map((row) => ({
        id: row.id,
        name: row.name,
        algorithm: row.algorithm,
        transports: parseTransports(row.transports_json),
        created_at: row.created_at,
        last_used_at: row.last_used_at,
      }));
      return c.json({ passkeys });
    } catch {
      return c.json({ passkeys: [] });
    }
  });

  app.post("/api/security/passkeys/register/options", async (c) => {
    const { rpId } = resolveRpFromRequest(c.req.url);
    const challenge = await createWebAuthnChallenge(c.env.DB, "register");
    const { results } = await c.env.DB.prepare(
      "SELECT id, transports_json FROM passkeys"
    ).all<{ id: string; transports_json: string | null }>();

    const userId = bytesToBase64Url(new TextEncoder().encode("crm-personal-owner"));
    return c.json({
      challenge,
      rp: { id: rpId, name: "CRM Personal" },
      user: {
        id: userId,
        name: "propietario@crm-personal",
        displayName: "Propietario CRM Personal",
      },
      excludeCredentials: results.map((r) => ({
        id: r.id,
        type: "public-key" as const,
        transports: parseTransports(r.transports_json),
      })),
      pubKeyCredParams: SUPPORTED_WEBAUTHN_ALGS.map((alg) => ({
        type: "public-key" as const,
        alg,
      })),
      authenticatorSelection: {
        residentKey: "preferred" as const,
        userVerification: "preferred" as const,
      },
      timeout: 60000,
    });
  });

  app.post("/api/security/passkeys/register/verify", async (c) => {
    const parsed = await parseJsonBody(c, passkeyRegisterVerifySchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    let decodedClientData: { challenge?: string };
    try {
      const raw = atob(
        body.clientDataJSON.replace(/-/g, "+").replace(/_/g, "/") +
          "=".repeat((4 - (body.clientDataJSON.length % 4)) % 4)
      );
      decodedClientData = JSON.parse(raw);
    } catch {
      return c.json({ error: "clientDataJSON inválido" }, 400);
    }

    if (!decodedClientData.challenge) {
      return c.json({ error: "Desafío WebAuthn ausente" }, 400);
    }
    const consumed = await consumeWebAuthnChallenge(
      c.env.DB,
      decodedClientData.challenge,
      "register"
    );
    if (!consumed) {
      return c.json({ error: "El desafío expiró; intenta registrar tu Passkey de nuevo" }, 400);
    }

    const { rpId, origin } = resolveRpFromRequest(c.req.url);
    const verified = await verifyClientDataAndRp({
      clientDataJSONBase64Url: body.clientDataJSON,
      authenticatorDataBase64Url: body.authenticatorData,
      expectedType: "webauthn.create",
      expectedChallenge: decodedClientData.challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    if (!verified.ok) {
      return c.json({ error: verified.error }, 400);
    }

    const algorithm = body.publicKeyAlgorithm ?? -7;
    if (!(SUPPORTED_WEBAUTHN_ALGS as readonly number[]).includes(algorithm)) {
      return c.json({ error: "Algoritmo de Passkey no soportado (usa ES256 o RS256)" }, 400);
    }

    const imported = await importPasskeySpki(body.publicKey, algorithm);
    if (!imported) {
      return c.json({ error: "No se pudo validar la clave pública de la Passkey" }, 400);
    }

    const existing = await c.env.DB.prepare(
      "SELECT id FROM passkeys WHERE id = ?"
    )
      .bind(body.id)
      .first();
    if (existing) {
      return c.json({ error: "Esta llave de acceso ya está registrada" }, 409);
    }

    const now = new Date().toISOString();
    const transports = body.transports ?? [];
    await c.env.DB.prepare(
      `INSERT INTO passkeys (
        id, name, public_key_spki, algorithm, counter, transports_json, created_at, last_used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
    )
      .bind(
        body.id,
        body.name,
        body.publicKey,
        algorithm,
        verified.authData.signCount,
        JSON.stringify(transports),
        now
      )
      .run();

    await recordSecurityEvent(
      c.env.DB,
      "passkey_added",
      getClientIp(c),
      getClientCountry(c),
      `Passkey añadida: ${body.name}`
    );

    const item: PasskeyItem = {
      id: body.id,
      name: body.name,
      algorithm,
      transports,
      created_at: now,
      last_used_at: null,
    };
    return c.json({ passkey: item }, 201);
  });

  app.delete("/api/security/passkeys/:id", async (c) => {
    const id = decodeURIComponent(c.req.param("id"));
    const existing = await c.env.DB.prepare(
      "SELECT id, name FROM passkeys WHERE id = ?"
    )
      .bind(id)
      .first<{ id: string; name: string }>();
    if (!existing) {
      return c.json({ error: "Passkey no encontrada" }, 404);
    }
    await c.env.DB.prepare("DELETE FROM passkeys WHERE id = ?").bind(id).run();
    await recordSecurityEvent(
      c.env.DB,
      "passkey_removed",
      getClientIp(c),
      getClientCountry(c),
      `Passkey eliminada: ${existing.name}`
    );
    return c.json({ deleted: true, id });
  });

  app.post("/api/auth/passkeys/login/options", async (c) => {
    const ip = getClientIp(c);
    const limit = await checkLoginRateLimit(c.env.DB, ip);
    if (!limit.allowed) {
      c.header("Retry-After", String(limit.retryAfterSeconds));
      return c.json(
        {
          error: "Demasiados intentos fallidos. Espera unos minutos.",
          retry_after_seconds: limit.retryAfterSeconds,
        },
        429
      );
    }

    const { results } = await c.env.DB.prepare(
      "SELECT id, transports_json FROM passkeys"
    ).all<{ id: string; transports_json: string | null }>();
    if (results.length === 0) {
      return c.json(
        { error: "No hay Passkeys registradas en esta cuenta" },
        404
      );
    }

    const { rpId } = resolveRpFromRequest(c.req.url);
    const challenge = await createWebAuthnChallenge(c.env.DB, "login");
    return c.json({
      challenge,
      rpId,
      allowCredentials: results.map((r) => ({
        id: r.id,
        type: "public-key" as const,
        transports: parseTransports(r.transports_json),
      })),
      userVerification: "preferred" as const,
      timeout: 60000,
    });
  });

  app.post("/api/auth/passkeys/login/verify", async (c) => {
    const ip = getClientIp(c);
    const country = getClientCountry(c);
    const limit = await checkLoginRateLimit(c.env.DB, ip);
    if (!limit.allowed) {
      c.header("Retry-After", String(limit.retryAfterSeconds));
      return c.json(
        {
          error: "Demasiados intentos fallidos. Espera unos minutos.",
          retry_after_seconds: limit.retryAfterSeconds,
        },
        429
      );
    }

    const parsed = await parseJsonBody(c, passkeyLoginVerifySchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    let decodedClientData: { challenge?: string };
    try {
      const raw = atob(
        body.clientDataJSON.replace(/-/g, "+").replace(/_/g, "/") +
          "=".repeat((4 - (body.clientDataJSON.length % 4)) % 4)
      );
      decodedClientData = JSON.parse(raw);
    } catch {
      return c.json({ error: "clientDataJSON inválido" }, 400);
    }

    if (!decodedClientData.challenge) {
      return c.json({ error: "Desafío WebAuthn ausente" }, 400);
    }

    const consumed = await consumeWebAuthnChallenge(
      c.env.DB,
      decodedClientData.challenge,
      "login"
    );
    if (!consumed) {
      return c.json({ error: "Desafío expirado; vuelve a intentarlo" }, 401);
    }

    const passkey = await c.env.DB.prepare(
      "SELECT * FROM passkeys WHERE id = ?"
    )
      .bind(body.id)
      .first<RawPasskeyRow>();
    if (!passkey) {
      await recordFailedLogin(c.env.DB, ip);
      return c.json({ error: "Passkey no reconocida" }, 401);
    }

    const { rpId, origin } = resolveRpFromRequest(c.req.url);
    const verified = await verifyClientDataAndRp({
      clientDataJSONBase64Url: body.clientDataJSON,
      authenticatorDataBase64Url: body.authenticatorData,
      expectedType: "webauthn.get",
      expectedChallenge: decodedClientData.challenge,
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
    if (!verified.ok) {
      await recordFailedLogin(c.env.DB, ip);
      return c.json({ error: verified.error }, 401);
    }

    const sigValid = await verifyPasskeyAssertion({
      publicKeySpki: passkey.public_key_spki,
      algorithm: passkey.algorithm,
      clientDataBytes: verified.clientDataBytes,
      authDataRaw: verified.authData.raw,
      signatureBase64Url: body.signature,
    });
    if (!sigValid) {
      await recordFailedLogin(c.env.DB, ip);
      await recordSecurityEvent(
        c.env.DB,
        "login_failed",
        ip,
        country,
        "Firma de Passkey inválida"
      );
      return c.json({ error: "No se pudo verificar la firma de la Passkey" }, 401);
    }

    const newCount = verified.authData.signCount;
    if (passkey.counter > 0 && newCount > 0 && newCount <= passkey.counter) {
      await recordSecurityEvent(
        c.env.DB,
        "login_failed",
        ip,
        country,
        `Contador WebAuthn sospechoso en ${passkey.name}`
      );
      return c.json({ error: "Passkey rechazada por contador inválido" }, 401);
    }

    const now = new Date().toISOString();
    await c.env.DB.prepare(
      "UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?"
    )
      .bind(Math.max(passkey.counter, newCount), now, passkey.id)
      .run();

    await clearFailedLogins(c.env.DB, ip);
    const sec = await getSecurityState(c.env.DB);
    const token = await createSessionToken(c.env, sec.session_version);
    setSessionCookie(c, token);
    await recordSecurityEvent(
      c.env.DB,
      "login_success",
      ip,
      country,
      `Acceso con Passkey (${passkey.name})`
    );

    return c.json({
      authenticated: true,
      auth_enabled: isPasswordConfigured(c.env),
      expires_in: SESSION_TTL_SECONDS,
    });
  });
}
