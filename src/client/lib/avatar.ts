import { isDiceBearAvatar, renderAdventurerDataUri } from "./dicebear";

const HTTP_URL_RE = /^https?:\/\//i;
const DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i;

export type AvatarMode = "avatar" | "photo" | "link" | "emoji";

export { isDiceBearAvatar };

export function isHttpAvatar(value: string | null | undefined): boolean {
  return typeof value === "string" && HTTP_URL_RE.test(value.trim());
}

export function isDataImageAvatar(
  value: string | null | undefined
): boolean {
  return typeof value === "string" && DATA_IMAGE_RE.test(value.trim());
}

export function isImageAvatar(value: string | null | undefined): boolean {
  return (
    isDiceBearAvatar(value) ||
    isDataImageAvatar(value) ||
    isHttpAvatar(value)
  );
}

/**
 * Resolves any image-based avatar (DiceBear recipe, compressed data URL, or HTTP URL)
 * to a renderable `src`/`href` string, or `null` if it is an emoji or empty.
 */
export function resolveAvatarSrc(
  value: string | null | undefined
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isDiceBearAvatar(trimmed)) {
    return renderAdventurerDataUri(trimmed);
  }
  if (isDataImageAvatar(trimmed) || isHttpAvatar(trimmed)) {
    return trimmed;
  }
  return null;
}

export function avatarModeOf(
  value: string | null | undefined
): AvatarMode {
  if (isDiceBearAvatar(value)) return "avatar";
  if (isDataImageAvatar(value)) return "photo";
  if (isHttpAvatar(value)) return "link";
  if (typeof value === "string" && value.trim().length > 0) return "emoji";
  return "avatar";
}

const MAX_DIMENSION = 256;
const MAX_DATA_URL_LENGTH = 80_000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const QUALITY_STEPS = [0.8, 0.7, 0.6, 0.5, 0.4];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("No se pudo leer el archivo"));
    };
    reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("No se pudo interpretar la imagen. Prueba con JPG o PNG."));
    image.src = source;
  });
}

/**
 * Reads an image file and returns a compressed data URL (max 256px side,
 * WebP/JPEG quality 0.8, under ~80 KB) ready to store in contacts.avatar.
 */
export async function compressImageToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Elige un archivo de imagen (JPG, PNG, WebP o GIF).");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("La imagen supera 20 MB. Elige una más ligera.");
  }

  const source = await readFileAsDataUrl(file);
  const image = await loadImage(source);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error("La imagen no tiene un tamaño válido.");
  }

  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(sourceWidth, sourceHeight)
  );
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("El navegador no pudo procesar la imagen.");

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  let best: string | null = null;
  for (const quality of QUALITY_STEPS) {
    const webp = canvas.toDataURL("image/webp", quality);
    const candidate = webp.startsWith("data:image/webp")
      ? webp
      : canvas.toDataURL("image/jpeg", quality);
    best = candidate;
    if (candidate.length <= MAX_DATA_URL_LENGTH) break;
  }

  if (!best || best.length > MAX_DATA_URL_LENGTH) {
    throw new Error(
      "No se pudo comprimir la imagen por debajo de 80 KB. Prueba con otra foto."
    );
  }

  return best;
}
