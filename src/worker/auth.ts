import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

export const SESSION_COOKIE_NAME = "crm_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 días
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_SECONDS = 15 * 60; // 15 minutos

export type AccessScope = "full" | "readonly";

export interface AuthEnv {
  APP_PASSWORD?: string;
  API_TOKEN?: string;
  API_TOKEN_READONLY?: string;
  SESSION_SECRET?: string;
  DB?: D1Database;
}

export interface SecurityStateRow {
  id: number;
  session_version: number;
  totp_enabled: number;
  totp_secret: string | null;
  totp_pending_secret: string | null;
  recovery_hashes: string | null;
  last_totp_step?: number | null;
  updated_at: string;
}

const memoryLastTotpStep = new WeakMap<D1Database, number>();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(digest);
}

/**
 * Constant-time string comparison by comparing SHA-256 digests byte-for-byte.
 */
export async function timingSafeEqualString(
  a: string,
  b: string
): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  if (ha.length !== hb.length) return false;
  let diff = 0;
  for (let i = 0; i < ha.length; i++) {
    diff |= ha[i] ^ hb[i];
  }
  return diff === 0;
}

export async function getSecurityState(
  db: D1Database | undefined
): Promise<SecurityStateRow> {
  const fallback: SecurityStateRow = {
    id: 1,
    session_version: 1,
    totp_enabled: 0,
    totp_secret: null,
    totp_pending_secret: null,
    recovery_hashes: null,
    last_totp_step: null,
    updated_at: new Date().toISOString(),
  };
  if (!db) return fallback;
  try {
    const row = await db
      .prepare("SELECT * FROM security_state WHERE id = 1")
      .first<SecurityStateRow>();
    return row ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Lectura estricta (fail-closed) para validar sesiones activas:
 * si `db` existe pero D1 lanza error, devuelve `null` en vez de degradar a versión 1.
 */
async function getSessionVersionStrict(
  db: D1Database | undefined
): Promise<number | null> {
  if (!db) return 1;
  try {
    const row = await db
      .prepare("SELECT session_version FROM security_state WHERE id = 1")
      .first<{ session_version: number }>();
    return row ? Number(row.session_version) : 1;
  } catch {
    return null;
  }
}

/**
 * Registra y valida que un intervalo TOTP de 30s no se haya usado ya en un inicio de sesión previo.
 */
export async function consumeTotpLoginStep(
  db: D1Database,
  matchedStep: number,
  persistedLastStep?: number | null
): Promise<boolean> {
  const memStep = memoryLastTotpStep.get(db) ?? -1;
  const dbStep =
    typeof persistedLastStep === "number" && Number.isFinite(persistedLastStep)
      ? persistedLastStep
      : -1;
  const highestUsed = Math.max(memStep, dbStep);
  if (matchedStep <= highestUsed) {
    return false;
  }
  memoryLastTotpStep.set(db, matchedStep);
  try {
    await db
      .prepare(
        "UPDATE security_state SET last_totp_step = ?, updated_at = ? WHERE id = 1"
      )
      .bind(matchedStep, new Date().toISOString())
      .run();
  } catch {
    // En esquemas legados sin columna 0012 el WeakMap mantiene protección en memoria.
  }
  return true;
}

export function clearTotpLoginStepMemory(db: D1Database): void {
  memoryLastTotpStep.delete(db);
}

export async function bumpSessionVersion(db: D1Database): Promise<number> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO security_state (id, session_version, totp_enabled, updated_at)
       VALUES (1, 2, 0, ?)
       ON CONFLICT(id) DO UPDATE SET
         session_version = session_version + 1,
         updated_at = excluded.updated_at`
    )
    .bind(now)
    .run();
  const state = await getSecurityState(db);
  return state.session_version;
}

export function getClientIp(c: Context): string {
  const cfIp = c.req.header("CF-Connecting-IP")?.trim();
  if (cfIp) return cfIp;
  const fwd = c.req.header("X-Forwarded-For")?.split(",")[0]?.trim();
  if (fwd) return fwd;
  return "local";
}

export function getClientCountry(c: Context): string | null {
  return c.req.header("CF-IPCountry")?.trim() || null;
}

export async function checkLoginRateLimit(
  db: D1Database,
  ip: string
): Promise<{ allowed: boolean; retryAfterSeconds: number; attempts: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const cutoff = nowSec - LOGIN_WINDOW_SECONDS;
  try {
    await db
      .prepare("DELETE FROM login_attempts WHERE attempted_at < ?")
      .bind(cutoff)
      .run();
    const res = await db
      .prepare(
        "SELECT COUNT(*) AS count, MIN(attempted_at) AS oldest FROM login_attempts WHERE ip = ? AND attempted_at >= ?"
      )
      .bind(ip, cutoff)
      .first<{ count: number; oldest: number | null }>();
    const count = Number(res?.count ?? 0);
    if (count >= LOGIN_MAX_ATTEMPTS) {
      const oldest = Number(res?.oldest ?? nowSec);
      const retryAfterSeconds = Math.max(
        1,
        oldest + LOGIN_WINDOW_SECONDS - nowSec
      );
      return { allowed: false, retryAfterSeconds, attempts: count };
    }
    return { allowed: true, retryAfterSeconds: 0, attempts: count };
  } catch {
    return { allowed: true, retryAfterSeconds: 0, attempts: 0 };
  }
}

export async function recordFailedLogin(
  db: D1Database,
  ip: string
): Promise<void> {
  try {
    await db
      .prepare(
        "INSERT INTO login_attempts (id, ip, attempted_at) VALUES (?, ?, ?)"
      )
      .bind(crypto.randomUUID(), ip, Math.floor(Date.now() / 1000))
      .run();
  } catch {
    // Non-fatal
  }
}

export async function clearFailedLogins(
  db: D1Database,
  ip: string
): Promise<void> {
  try {
    await db.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
  } catch {
    // Non-fatal
  }
}

export async function recordSecurityEvent(
  db: D1Database,
  eventType: string,
  ip: string | null,
  country: string | null,
  detail: string | null = null
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO security_events (id, event_type, ip, country, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        crypto.randomUUID(),
        eventType,
        ip,
        country,
        detail,
        new Date().toISOString()
      )
      .run();
  } catch {
    // Non-fatal
  }
}

async function getSigningKey(env: AuthEnv): Promise<CryptoKey> {
  const secretSource =
    (env.SESSION_SECRET && env.SESSION_SECRET.trim()) ||
    `crm-personal-session::${env.APP_PASSWORD ?? "dev"}`;
  const keyBytes = await sha256Bytes(secretSource);
  return crypto.subtle.importKey(
    "raw",
    keyBytes.buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(
  env: AuthEnv,
  sessionVersion?: number
): Promise<string> {
  const version =
    sessionVersion ?? (await getSecurityState(env.DB)).session_version;
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const payload = `v${version}.${exp}.${nonce}`;
  const key = await getSigningKey(env);
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload)
  );
  return `${payload}.${toHex(sig)}`;
}

export async function verifySessionToken(
  token: string | undefined,
  env: AuthEnv
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  let version = 1;
  let expStr = "";
  let nonce = "";
  let sigHex = "";
  let payload = "";

  if (parts.length === 4 && parts[0].startsWith("v")) {
    version = Number(parts[0].slice(1));
    expStr = parts[1];
    nonce = parts[2];
    sigHex = parts[3];
    payload = `${parts[0]}.${expStr}.${nonce}`;
  } else if (parts.length === 3) {
    // Compatibilidad con tokens antiguos de versión 1
    version = 1;
    expStr = parts[0];
    nonce = parts[1];
    sigHex = parts[2];
    payload = `${expStr}.${nonce}`;
  } else {
    return false;
  }

  const exp = Number(expStr);
  if (!Number.isFinite(version) || !Number.isFinite(exp) || !nonce || !sigHex) {
    return false;
  }
  if (exp < Math.floor(Date.now() / 1000)) return false;

  const currentVersion = await getSessionVersionStrict(env.DB);
  if (currentVersion === null || version !== currentVersion) return false;

  const key = await getSigningKey(env);
  const expectedSig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload)
  );
  return timingSafeEqualString(sigHex, toHex(expectedSig));
}

export function isPasswordConfigured(env: AuthEnv): boolean {
  return Boolean(env.APP_PASSWORD && env.APP_PASSWORD.trim().length > 0);
}

export function isApiTokenConfigured(env: AuthEnv): boolean {
  return Boolean(
    (env.API_TOKEN && env.API_TOKEN.trim().length > 0) ||
      (env.API_TOKEN_READONLY && env.API_TOKEN_READONLY.trim().length > 0)
  );
}

export async function getBearerAccessScope(
  c: Context,
  env: AuthEnv
): Promise<AccessScope | null> {
  const authHeader = c.req.header("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const candidate = match[1].trim();
  if (!candidate) return null;

  if (env.API_TOKEN && env.API_TOKEN.trim().length > 0) {
    if (await timingSafeEqualString(candidate, env.API_TOKEN.trim())) {
      return "full";
    }
  }
  if (env.API_TOKEN_READONLY && env.API_TOKEN_READONLY.trim().length > 0) {
    if (await timingSafeEqualString(candidate, env.API_TOKEN_READONLY.trim())) {
      return "readonly";
    }
  }
  return null;
}

export async function hasValidBearerToken(
  c: Context,
  env: AuthEnv
): Promise<boolean> {
  return (await getBearerAccessScope(c, env)) !== null;
}

export async function getWebAccessScope(
  c: Context,
  env: AuthEnv
): Promise<AccessScope | null> {
  if (!isPasswordConfigured(env)) {
    if (isApiTokenConfigured(env)) {
      return getBearerAccessScope(c, env);
    }
    return "full";
  }
  const cookie = getCookie(c, SESSION_COOKIE_NAME);
  if (await verifySessionToken(cookie, env)) return "full";
  return getBearerAccessScope(c, env);
}

export async function isWebAuthenticated(
  c: Context,
  env: AuthEnv
): Promise<boolean> {
  return (await getWebAccessScope(c, env)) !== null;
}

export async function getMcpAccessScope(
  c: Context,
  env: AuthEnv
): Promise<AccessScope | null> {
  if (isApiTokenConfigured(env)) {
    return getBearerAccessScope(c, env);
  }
  if (isPasswordConfigured(env)) {
    const cookie = getCookie(c, SESSION_COOKIE_NAME);
    return (await verifySessionToken(cookie, env)) ? "full" : null;
  }
  return "full";
}

export async function isMcpAuthorized(
  c: Context,
  env: AuthEnv
): Promise<boolean> {
  return (await getMcpAccessScope(c, env)) !== null;
}

export function setSessionCookie(c: Context, token: string): void {
  const url = new URL(c.req.url);
  const isHttps =
    url.protocol === "https:" ||
    c.req.header("x-forwarded-proto") === "https";
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}
