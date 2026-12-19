import type { AuthEnv } from "./auth";
import { hashRecoveryCode } from "./totp";

const ENC_PREFIX = "enc:v1:";
const HMAC_PREFIX = "hmac:v1:";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function resolveMasterSecret(env: AuthEnv): string {
  return (
    (env.SESSION_SECRET && env.SESSION_SECRET.trim()) ||
    `crm-personal-session::${env.APP_PASSWORD ?? "dev"}`
  );
}

async function deriveAesGcmKey(env: AuthEnv): Promise<CryptoKey> {
  const material = new TextEncoder().encode(
    `crm-personal-aes-gcm-v1::${resolveMasterSecret(env)}`
  );
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

async function deriveRecoveryHmacKey(env: AuthEnv): Promise<CryptoKey> {
  const material = new TextEncoder().encode(
    `crm-personal-recovery-hmac-v1::${resolveMasterSecret(env)}`
  );
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

/**
 * Cifra un secreto sensible (ej. semilla TOTP) con AES-256-GCM antes de guardarlo en D1.
 */
export async function encryptSecretAtRest(
  plaintext: string,
  env: AuthEnv
): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const key = await deriveAesGcmKey(env);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );
  return `${ENC_PREFIX}${toHex(iv)}:${toHex(new Uint8Array(cipherBuf))}`;
}

/**
 * Descifra un secreto almacenado con `encryptSecretAtRest`.
 * Mantiene compatibilidad transparente de lectura con semillas Base32 legadas sin prefijo.
 */
export async function decryptSecretAtRest(
  stored: string | null | undefined,
  env: AuthEnv
): Promise<string | null> {
  if (!stored) return null;
  if (!stored.startsWith(ENC_PREFIX)) {
    return stored;
  }
  const rest = stored.slice(ENC_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep === -1) return null;
  const iv = fromHex(rest.slice(0, sep));
  const cipher = fromHex(rest.slice(sep + 1));
  if (!iv || iv.length !== 12 || !cipher || cipher.length === 0) return null;
  try {
    const key = await deriveAesGcmKey(env);
    const ivBuf = new Uint8Array(iv.byteLength);
    ivBuf.set(iv);
    const cipherBuf = new Uint8Array(cipher.byteLength);
    cipherBuf.set(cipher);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBuf },
      key,
      cipherBuf
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(ENC_PREFIX));
}

/**
 * Firma un código de recuperación con HMAC-SHA256 vinculado al secreto del servidor.
 */
export async function hmacRecoveryCode(
  code: string,
  env: AuthEnv
): Promise<string> {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const key = await deriveRecoveryHmacKey(env);
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(normalized)
  );
  return `${HMAC_PREFIX}${toHex(new Uint8Array(sig))}`;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifica un código de recuperación contra hashes HMAC-SHA256 (v1) o SHA-256 legados.
 * Devuelve el índice coincidente o -1.
 */
export async function findMatchingRecoveryCodeIndex(
  code: string,
  storedHashes: string[],
  env: AuthEnv
): Promise<number> {
  const [hmacCandidate, legacyCandidate] = await Promise.all([
    hmacRecoveryCode(code, env),
    hashRecoveryCode(code),
  ]);
  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const target = storedHashes[i];
    const ok = target.startsWith(HMAC_PREFIX)
      ? constantTimeStringEqual(target, hmacCandidate)
      : constantTimeStringEqual(target, legacyCandidate);
    if (ok && matchedIndex === -1) {
      matchedIndex = i;
    }
  }
  return matchedIndex;
}
