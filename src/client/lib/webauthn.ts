import { api } from "./api";

function bytesToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBuffer(input: string): ArrayBuffer {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials?.create === "function" &&
    typeof navigator.credentials?.get === "function"
  );
}

export async function registerPasskeyOnDevice(deviceName: string) {
  if (!isWebAuthnSupported()) {
    throw new Error("Este navegador no soporta Passkeys (WebAuthn)");
  }
  const options = await api.getPasskeyRegisterOptions();
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(options.challenge),
    rp: options.rp,
    user: {
      id: base64UrlToBuffer(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    excludeCredentials: options.excludeCredentials.map((cred) => ({
      id: base64UrlToBuffer(cred.id),
      type: "public-key",
      transports: cred.transports as AuthenticatorTransport[] | undefined,
    })),
    pubKeyCredParams: options.pubKeyCredParams,
    authenticatorSelection: options.authenticatorSelection,
    timeout: options.timeout,
    attestation: "none",
  };

  const credential = (await navigator.credentials.create({
    publicKey,
  })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error("Registro de Passkey cancelado");
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  const spki =
    typeof response.getPublicKey === "function" ? response.getPublicKey() : null;
  const authData =
    typeof response.getAuthenticatorData === "function"
      ? response.getAuthenticatorData()
      : null;
  const alg =
    typeof response.getPublicKeyAlgorithm === "function"
      ? response.getPublicKeyAlgorithm()
      : -7;
  const transports =
    typeof response.getTransports === "function" ? response.getTransports() : [];

  if (!spki || !authData) {
    throw new Error(
      "Tu navegador no expuso la clave pública SPKI requerida para Passkeys"
    );
  }

  return api.verifyPasskeyRegister({
    id: credential.id,
    name: deviceName.trim() || "Mi dispositivo",
    clientDataJSON: bytesToBase64Url(response.clientDataJSON),
    authenticatorData: bytesToBase64Url(authData),
    publicKey: bytesToBase64Url(spki),
    publicKeyAlgorithm: alg,
    transports,
  });
}

export async function loginWithPasskeyOnDevice() {
  if (!isWebAuthnSupported()) {
    throw new Error("Este navegador no soporta Passkeys (WebAuthn)");
  }
  const options = await api.getPasskeyLoginOptions();
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(options.challenge),
    rpId: options.rpId,
    allowCredentials: options.allowCredentials.map((cred) => ({
      id: base64UrlToBuffer(cred.id),
      type: "public-key",
      transports: cred.transports as AuthenticatorTransport[] | undefined,
    })),
    userVerification: options.userVerification,
    timeout: options.timeout,
  };

  const credential = (await navigator.credentials.get({
    publicKey,
  })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error("Inicio de sesión con Passkey cancelado");
  }

  const response = credential.response as AuthenticatorAssertionResponse;
  return api.verifyPasskeyLogin({
    id: credential.id,
    clientDataJSON: bytesToBase64Url(response.clientDataJSON),
    authenticatorData: bytesToBase64Url(response.authenticatorData),
    signature: bytesToBase64Url(response.signature),
  });
}
