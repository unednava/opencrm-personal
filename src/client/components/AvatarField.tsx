import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  Image as ImageIcon,
  Link2,
  Loader2,
  Smile,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Circle } from "../../shared/types";
import {
  compressImageToAvatar,
  isHttpAvatar,
  type AvatarMode,
} from "../lib/avatar";
import { btnSecondary, cx, inputCls } from "../lib/ui";
import { Avatar } from "./primitives";
import { AdventurerBuilder } from "./AdventurerBuilder";

const EMOJI_OPTIONS = [
  "😀",
  "😊",
  "💐",
  "🎸",
  "☕",
  "💼",
  "🎨",
  "⚽",
  "🐶",
  "🌊",
  "🎮",
  "📚",
  "✈️",
  "🍕",
  "🌻",
  "🎧",
];

const MODES: Array<{ key: AvatarMode; label: string; icon: LucideIcon }> = [
  { key: "avatar", label: "Avatar", icon: Sparkles },
  { key: "photo", label: "Foto", icon: ImageIcon },
  { key: "link", label: "Enlace", icon: Link2 },
  { key: "emoji", label: "Emoji", icon: Smile },
];

export function AvatarField({
  name,
  circle,
  mode,
  onModeChange,
  avatarRecipe,
  onAvatarRecipeChange,
  photoData,
  onPhotoDataChange,
  linkValue,
  onLinkChange,
  emojiValue,
  onEmojiChange,
  error,
  onClearError,
}: {
  name: string;
  circle: Circle;
  mode: AvatarMode;
  onModeChange: (mode: AvatarMode) => void;
  avatarRecipe: string;
  onAvatarRecipeChange: (value: string) => void;
  photoData: string;
  onPhotoDataChange: (value: string) => void;
  linkValue: string;
  onLinkChange: (value: string) => void;
  emojiValue: string;
  onEmojiChange: (value: string) => void;
  error?: string | null;
  onClearError?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [previewLink, setPreviewLink] = useState(() =>
    isHttpAvatar(linkValue) ? linkValue.trim() : ""
  );

  useEffect(() => {
    if (mode !== "link") return;
    const trimmed = linkValue.trim();
    if (!trimmed || !isHttpAvatar(trimmed)) {
      setPreviewLink("");
      return;
    }
    const timer = window.setTimeout(() => setPreviewLink(trimmed), 350);
    return () => window.clearTimeout(timer);
  }, [linkValue, mode]);

  const preview =
    mode === "avatar"
      ? avatarRecipe.trim()
      : mode === "photo"
        ? photoData
        : mode === "link"
          ? previewLink
          : emojiValue.trim();
  const linkIsInvalid =
    mode === "link" && linkValue.trim() !== "" && !isHttpAvatar(linkValue);
  const approximateKb =
    photoData.length > 0
      ? Math.max(
          1,
          Math.round(((photoData.length - photoData.indexOf(",") - 1) * 3) / 4 / 1024)
        )
      : 0;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProcessing(true);
    setFileError(null);
    onClearError?.();
    try {
      const compressed = await compressImageToAvatar(file);
      onPhotoDataChange(compressed);
      onModeChange("photo");
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "No se pudo procesar la imagen"
      );
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="min-w-0 max-w-full rounded-2xl border border-stone-200 bg-stone-50/60 p-3.5 dark:border-white/[0.08] dark:bg-[#2A2723]/10">
      <div className="sticky -top-4 z-20 -mx-3.5 -mt-3.5 mb-3 flex items-center justify-center gap-3 rounded-t-2xl border-b border-stone-200/80 bg-stone-50 px-3.5 py-2.5 shadow-[0_10px_18px_-16px_rgba(28,25,23,0.45)] dark:border-white/[0.08] dark:bg-[#252320] sm:gap-5 sm:py-3">
        <div className="relative flex shrink-0 items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-[2.25rem] bg-gradient-to-br from-indigo-100 via-rose-50 to-amber-100 dark:from-indigo-500/20 dark:via-rose-500/10 dark:to-amber-500/20"
          />
          <Avatar
            name={name.trim() || "Nuevo contacto"}
            avatar={preview || null}
            circle={circle}
            size="hero"
            className="relative h-28 w-28 text-5xl shadow-md sm:h-32 sm:w-32 sm:text-6xl"
          />
        </div>
        <div className="flex min-w-0 max-w-[9.5rem] flex-col items-start gap-1 sm:max-w-xs">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden="true" />
            Vista previa
          </span>
          {mode !== "avatar" && (
            <p className="text-[11px] leading-4 text-stone-500 dark:text-stone-400">
              {mode === "photo"
                ? "Se ajusta a máx. 256×256 px y se comprime antes de guardarla."
                : mode === "link"
                  ? "Pega la URL pública de una imagen (https://…)."
                  : "Elige un emoji o déjalo vacío para usar las iniciales."}
            </p>
          )}
        </div>
      </div>

      <div
        className="mt-3 grid min-w-0 max-w-full grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-stone-200 dark:bg-[#211F1C] dark:ring-white/[0.08] sm:flex sm:gap-0.5"
        role="tablist"
        aria-label="Tipo de avatar"
      >
        {MODES.map((item) => {
          const active = mode === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                onModeChange(item.key);
                onClearError?.();
              }}
              className={cx(
                "inline-flex min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:shrink-0 sm:justify-start sm:gap-1.5 sm:px-2.5",
                active
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-stone-500 hover:bg-stone-50 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-[#2A2723]/60 dark:hover:text-[#F5F2ED]"
              )}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        {mode === "avatar" && (
          <AdventurerBuilder
            value={avatarRecipe}
            onChange={(recipe) => {
              onAvatarRecipeChange(recipe);
              onClearError?.();
            }}
            contactName={name}
          />
        )}

        {mode === "photo" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing}
              className={cx(btnSecondary, "px-3 py-1.5 text-xs")}
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {photoData ? "Cambiar foto" : "Subir foto"}
            </button>
            {photoData && (
              <button
                type="button"
                onClick={() => {
                  onPhotoDataChange("");
                  setFileError(null);
                  onClearError?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-400/30 bg-white dark:bg-[#211F1C] px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 transition hover:bg-rose-50 dark:hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Quitar
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Subir foto de perfil"
              onChange={handleFile}
            />
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              JPG, PNG, WebP o GIF
            </span>
            {photoData && !processing && (
              <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-100 dark:ring-emerald-400/30">
                ~{approximateKb} KB
              </span>
            )}
          </div>
        )}

        {mode === "link" && (
          <div>
            <input
              type="url"
              value={linkValue}
              onChange={(event) => {
                onLinkChange(event.target.value);
                onClearError?.();
              }}
              className={cx(
                inputCls,
                linkIsInvalid && "border-amber-300 focus:border-amber-400"
              )}
              placeholder="https://ejemplo.com/foto.jpg"
              aria-label="URL de la foto de perfil"
            />
            {linkIsInvalid && (
              <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                El enlace debe empezar por https:// o http://
              </p>
            )}
          </div>
        )}

        {mode === "emoji" && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={emojiValue}
                onChange={(event) => {
                  onEmojiChange(event.target.value);
                  onClearError?.();
                }}
                className={cx(inputCls, "max-w-24 text-center text-lg")}
                maxLength={8}
                placeholder="😊"
                aria-label="Emoji del avatar"
              />
              <span className="text-[11px] text-stone-500 dark:text-stone-400">
                Vacío = iniciales
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {EMOJI_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onEmojiChange(emojiValue === emoji ? "" : emoji);
                    onClearError?.();
                  }}
                  className={cx(
                    "grid h-8 w-8 place-items-center rounded-lg text-lg transition hover:bg-indigo-50 dark:hover:bg-indigo-500/15",
                    emojiValue === emoji &&
                      "bg-indigo-50 dark:bg-indigo-500/15 ring-1 ring-indigo-200 dark:ring-indigo-400/30"
                  )}
                  aria-label={`Usar ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {(fileError || error) && (
        <p className="mt-2 rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
          {fileError ?? error}
        </p>
      )}
    </div>
  );
}
