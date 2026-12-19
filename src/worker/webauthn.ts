/**
 * Verificación criptográfica WebAuthn (Passkeys) sin dependencias externas,
 * usando exclusivamente Web Crypto API nativa de Cloudflare Workers.
 * Soporta ES256 (-7, ECDSA P-256 + SHA-256) y RS256 (-257, RSASSA-PKCS1-v1_5 + SHA-256).
 */

export const SUPPORTED_WEBAUTHN_ALGS = [-7, -257] as const;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.trim();
  if (!clean || !/^[A-Za-z0-9_-]+$/.test(clean)) return null;
  const padded = clean.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (clean.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function generateWebAuthnChallenge(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function resolveRpFromRequest(requestUrl: string): {
  rpId: string;
  origin: string;
} {
  const parsed = new URL(requestUrl);
  return {
    rpId: parsed.hostname,
    origin: parsed.origin,
  };
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Convierte una firma ECDSA en formato ASN.1 DER (usado por WebAuthn) a
 * formato raw IEEE P1363 (r || s de 64 bytes) requerido por Web Crypto API.
 */
export function derEcdsaToP1363(
  der: Uint8Array,
  coordLen = 32
): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 1;
  let seqLen = der[offset++];
  if (seqLen & 0x80) {
    const lenBytes = seqLen & 0x7f;
    if (lenBytes === 0 || lenBytes > 2 || offset + lenBytes > der.length) {
      return null;
    }
    seqLen = 0;
    for (let i = 0; i < lenBytes; i++) {
      seqLen = (seqLen << 8) | der[offset++];
    }
  }
  if (offset + seqLen > der.length) return null;

  const readInt = (): Uint8Array | null => {
    if (offset >= der.length || der[offset++] !== 0x02) return null;
    if (offset >= der.length) return null;
    const len = der[offset++];
    if (len === 0 || offset + len > der.length) return null;
    let slice = der.subarray(offset, offset + len);
    offset += len;
    while (slice.length > coordLen && slice[0] === 0x00) {
      slice = slice.subarray(1);
    }
    if (slice.length > coordLen) return null;
    const out = new Uint8Array(coordLen);
    out.set(slice, coordLen - slice.length);
    return out;
  };

  const r = readInt();
  const s = readInt();
  if (!r || !s) return null;
  const raw = new Uint8Array(coordLen * 2);
  raw.set(r, 0);
  raw.set(s, coordLen);
  return raw;
}

export async function importPasskeySpki(
  spkiBase64Url: string,
  algorithm: number
): Promise<CryptoKey | null> {
  const spki = base64UrlToBytes(spkiBase64Url);
  if (!spki || spki.length < 32) return null;
  const keyBuffer = new Uint8Array(spki.byteLength);
  keyBuffer.set(spki);

  try {
    if (algorithm === -7) {
      return await crypto.subtle.importKey(
        "spki",
        keyBuffer,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
    }
    if (algorithm === -257) {
      return await crypto.subtle.importKey(
        "spki",
        keyBuffer,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
      );
    }
    return null;
  } catch {
    return null;
  }
}

export interface ParsedAuthData {
  rpIdHash: Uint8Array;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  signCount: number;
  raw: Uint8Array;
}

export function parseAuthenticatorData(
  authDataBase64Url: string
): ParsedAuthData | null {
  const raw = base64UrlToBytes(authDataBase64Url);
  if (!raw || raw.length < 37) return null;
  const rpIdHash = raw.subarray(0, 32);
  const flags = raw[32];
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const signCount = view.getUint32(33, false);
  return {
    rpIdHash,
    flags,
    userPresent: (flags & 0x01) !== 0,
    userVerified: (flags & 0x04) !== 0,
    signCount,
    raw,
  };
}

export async function verifyClientDataAndRp(params: {
  clientDataJSONBase64Url: string;
  authenticatorDataBase64Url: string;
  expectedType: "webauthn.create" | "webauthn.get";
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): Promise<
  | { ok: true; clientDataBytes: Uint8Array; authData: ParsedAuthData }
  | { ok: false; error: string }
> {
  const clientDataBytes = base64UrlToBytes(params.clientDataJSONBase64Url);
  if (!clientDataBytes) {
    return { ok: false, error: "clientDataJSON inválido" };
  }

  let parsed: { type?: string; challenge?: string; origin?: string };
  try {
    parsed = JSON.parse(new TextDecoder().decode(clientDataBytes));
  } catch {
    return { ok: false, error: "clientDataJSON mal formado" };
  }

  if (parsed.type !== params.expectedType) {
    return { ok: false, error: "Tipo de operación WebAuthn inválido" };
  }
  if (parsed.challenge !== params.expectedChallenge) {
    return { ok: false, error: "Desafío WebAuthn inválido o expirado" };
  }
  if (parsed.origin !== params.expectedOrigin) {
    return { ok: false, error: "Origen WebAuthn no coincide" };
  }

  const authData = parseAuthenticatorData(params.authenticatorDataBase64Url);
  if (!authData) {
    return { ok: false, error: "authenticatorData inválido" };
  }
  if (!authData.userPresent) {
    return { ok: false, error: "Presencia del usuario no confirmada" };
  }

  const expectedRpHash = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(params.expectedRpId)
    )
  );
  if (!constantTimeBytesEqual(authData.rpIdHash, expectedRpHash)) {
    return { ok: false, error: "Dominio WebAuthn (rpId) no coincide" };
  }

  return { ok: true, clientDataBytes, authData };
}

export async function verifyPasskeyAssertion(params: {
  publicKeySpki: string;
  algorithm: number;
  clientDataBytes: Uint8Array;
  authDataRaw: Uint8Array;
  signatureBase64Url: string;
}): Promise<boolean> {
  const key = await importPasskeySpki(params.publicKeySpki, params.algorithm);
  if (!key) return false;

  const sigBytes = base64UrlToBytes(params.signatureBase64Url);
  if (!sigBytes) return false;

  const clientDataBuf = new Uint8Array(params.clientDataBytes.byteLength);
  clientDataBuf.set(params.clientDataBytes);
  const clientDataHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", clientDataBuf)
  );

  const signedPayload = new Uint8Array(
    params.authDataRaw.length + clientDataHash.length
  );
  signedPayload.set(params.authDataRaw, 0);
  signedPayload.set(clientDataHash, params.authDataRaw.length);

  if (params.algorithm === -7) {
    // Acepta firma DER estándar WebAuthn (y P1363 raw de 64 bytes como respaldo en pruebas)
    const rawSig =
      sigBytes.length === 64 ? sigBytes : derEcdsaToP1363(sigBytes, 32);
    if (!rawSig) return false;
    const rawSigBuf = new Uint8Array(rawSig.byteLength);
    rawSigBuf.set(rawSig);
    return crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      rawSigBuf,
      signedPayload
    );
  }

  if (params.algorithm === -257) {
    const sigBuf = new Uint8Array(sigBytes.byteLength);
    sigBuf.set(sigBytes);
    return crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      key,
      sigBuf,
      signedPayload
    );
  }

  return false;
}
