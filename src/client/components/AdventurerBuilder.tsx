import { useMemo, useState, type ReactNode } from "react";
import {
  Ban,
  Glasses,
  Palette,
  Scissors,
  Shuffle,
  Smile,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import {
  ADVENTURER_BG_COLORS,
  ADVENTURER_EARRINGS,
  ADVENTURER_EYEBROWS,
  ADVENTURER_EYES,
  ADVENTURER_FEATURES,
  ADVENTURER_GLASSES,
  ADVENTURER_HAIR_COLORS,
  ADVENTURER_HAIR_LONG,
  ADVENTURER_HAIR_SHORT,
  ADVENTURER_MOUTHS,
  ADVENTURER_SKIN_COLORS,
  parseAdventurerRecipe,
  randomAdventurerConfig,
  renderAdventurerPartDataUri,
  serializeAdventurerRecipe,
  type AdventurerConfig,
} from "../lib/dicebear";
import { btnSecondary, cx } from "../lib/ui";

type BuilderTab = "hair" | "face" | "accessories" | "background";
type HairFilter = "short" | "long" | "none";
type FacePart = "eyes" | "eyebrows" | "mouth";

const TABS: { key: BuilderTab; label: string; icon: LucideIcon }[] = [
  { key: "hair", label: "Pelo", icon: Scissors },
  { key: "face", label: "Rostro", icon: Smile },
  { key: "accessories", label: "Accesorios", icon: Glasses },
  { key: "background", label: "Fondo", icon: Palette },
];

const HAIR_FILTERS: { key: HairFilter; label: string }[] = [
  { key: "short", label: "Corto" },
  { key: "long", label: "Largo" },
  { key: "none", label: "Sin pelo" },
];

const FACE_PARTS: { key: FacePart; label: string }[] = [
  { key: "eyes", label: "Ojos" },
  { key: "eyebrows", label: "Cejas" },
  { key: "mouth", label: "Boca" },
];

const SMALL_BTN = cx(btnSecondary, "px-3 py-1.5 text-xs");
const THUMB_GRID = "grid grid-cols-4 gap-2 sm:grid-cols-6";
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

export function AdventurerBuilder({
  value,
  onChange,
  contactName,
}: {
  value: string;
  onChange: (recipe: string) => void;
  contactName?: string;
}) {
  const [tab, setTab] = useState<BuilderTab>("hair");
  const [hairFilter, setHairFilter] = useState<HairFilter>("short");
  const [facePart, setFacePart] = useState<FacePart>("eyes");

  const config = useMemo(
    () =>
      parseAdventurerRecipe(value, contactName?.trim() || undefined),
    [value, contactName]
  );
  const active = value.trim().length > 0;

  function apply(patch: Partial<AdventurerConfig>) {
    onChange(serializeAdventurerRecipe({ ...config, ...patch }));
  }

  function randomize() {
    onChange(serializeAdventurerRecipe(randomAdventurerConfig()));
  }

  if (!active) {
    const seeded = contactName?.trim();
    return (
      <div className="rounded-xl border border-dashed border-stone-200 bg-white/70 p-3 dark:border-white/[0.12] dark:bg-[#2A2723]/40">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onChange(
                serializeAdventurerRecipe(
                  randomAdventurerConfig(seeded || undefined)
                )
              )
            }
            className={SMALL_BTN}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Crear avatar
          </button>
          <button type="button" onClick={randomize} className={SMALL_BTN}>
            <Shuffle className="h-3.5 w-3.5" />
            Aleatorio
          </button>
        </div>
        <p className="mt-1.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
          Construye un retrato propio o deja las iniciales en su lugar.
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-full rounded-2xl border border-stone-200 bg-white p-3 sm:p-4 dark:border-white/[0.08] dark:bg-[#211F1C]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
          Constructor de avatar
        </p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={randomize} className={SMALL_BTN}>
            <Shuffle className="h-3.5 w-3.5" />
            Aleatorio
          </button>
          <button
            type="button"
            onClick={() => onChange("")}
            title="Quitar el avatar y usar las iniciales"
            className={cx(
              btnSecondary,
              "px-3 py-1.5 text-xs text-stone-500 dark:text-stone-400"
            )}
          >
            <UserRound className="h-3.5 w-3.5" />
            Usar iniciales
          </button>
        </div>
      </div>

      <div className="mt-3 min-w-0 max-w-full rounded-2xl bg-stone-100 p-1 dark:bg-white/[0.06]">
        <div
          role="tablist"
          aria-label="Categorías del avatar"
          className="grid min-w-0 max-w-full grid-cols-2 gap-1 sm:grid-cols-4"
        >
          {TABS.map((item) => {
            const selected = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(item.key)}
                className={cx(
                  "inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition active:scale-[0.98]",
                  FOCUS_RING,
                  selected
                    ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
                    : "text-stone-500 hover:bg-white/70 hover:text-stone-800 dark:text-stone-300 dark:hover:bg-white/[0.08] dark:hover:text-[#F5F2ED]"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 space-y-3.5">
        {tab === "hair" && (
          <>
            <SwatchRow
              label="Color de pelo"
              selectedLabel={
                ADVENTURER_HAIR_COLORS.find(
                  (color) =>
                    color.hex.toLowerCase() === config.hairColor.toLowerCase()
                )?.label
              }
            >
              {ADVENTURER_HAIR_COLORS.map((color) => (
                <ColorSwatch
                  key={color.hex}
                  hex={color.hex}
                  label={color.label}
                  group="Color de pelo"
                  selected={
                    config.hairColor.toLowerCase() === color.hex.toLowerCase()
                  }
                  onSelect={() => apply({ hairColor: color.hex })}
                />
              ))}
            </SwatchRow>

            <PillRow>
              {HAIR_FILTERS.map((filter) => (
                <Pill
                  key={filter.key}
                  label={filter.label}
                  selected={hairFilter === filter.key}
                  onSelect={() => setHairFilter(filter.key)}
                />
              ))}
            </PillRow>

            {hairFilter === "none" ? (
              <div className={THUMB_GRID}>
                <Thumb
                  label="Sin pelo"
                  caption="Sin pelo"
                  empty
                  selected={config.hair === "none"}
                  onSelect={() => apply({ hair: "none" })}
                />
              </div>
            ) : (
              <div className={THUMB_GRID}>
                {(hairFilter === "long"
                  ? ADVENTURER_HAIR_LONG
                  : ADVENTURER_HAIR_SHORT
                ).map((hair, index) => (
                  <Thumb
                    key={hair}
                    label={`${
                      hairFilter === "long" ? "Pelo largo" : "Pelo corto"
                    } ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.hair === hair}
                    shape="square"
                    uri={renderAdventurerPartDataUri("hair", hair, {
                      hairColor: config.hairColor,
                    })}
                    onSelect={() => apply({ hair })}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === "face" && (
          <>
            <SwatchRow
              label="Tono de piel"
              selectedLabel={
                ADVENTURER_SKIN_COLORS.find(
                  (color) =>
                    color.hex.toLowerCase() === config.skinColor.toLowerCase()
                )?.label
              }
            >
              {ADVENTURER_SKIN_COLORS.map((color) => (
                <ColorSwatch
                  key={color.hex}
                  hex={color.hex}
                  label={color.label}
                  group="Tono de piel"
                  selected={
                    config.skinColor.toLowerCase() === color.hex.toLowerCase()
                  }
                  onSelect={() => apply({ skinColor: color.hex })}
                />
              ))}
            </SwatchRow>

            <PillRow>
              {FACE_PARTS.map((part) => (
                <Pill
                  key={part.key}
                  label={part.label}
                  selected={facePart === part.key}
                  onSelect={() => setFacePart(part.key)}
                />
              ))}
            </PillRow>

            <div className={THUMB_GRID}>
              {facePart === "eyes" &&
                ADVENTURER_EYES.map((eyes, index) => (
                  <Thumb
                    key={eyes}
                    label={`Ojos variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.eyes === eyes}
                    uri={renderAdventurerPartDataUri("eyes", eyes)}
                    onSelect={() => apply({ eyes })}
                  />
                ))}
              {facePart === "eyebrows" &&
                ADVENTURER_EYEBROWS.map((eyebrows, index) => (
                  <Thumb
                    key={eyebrows}
                    label={`Cejas variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.eyebrows === eyebrows}
                    uri={renderAdventurerPartDataUri("eyebrows", eyebrows, {
                      hairColor: config.hairColor,
                    })}
                    onSelect={() => apply({ eyebrows })}
                  />
                ))}
              {facePart === "mouth" &&
                ADVENTURER_MOUTHS.map((mouth, index) => (
                  <Thumb
                    key={mouth}
                    label={`Boca variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.mouth === mouth}
                    uri={renderAdventurerPartDataUri("mouth", mouth)}
                    onSelect={() => apply({ mouth })}
                  />
                ))}
            </div>
          </>
        )}

        {tab === "accessories" && (
          <>
            <Section title="Lentes">
              <div className={THUMB_GRID}>
                <Thumb
                  label="Sin lentes"
                  caption="Sin lentes"
                  empty
                  selected={config.glasses === "none"}
                  onSelect={() => apply({ glasses: "none" })}
                />
                {ADVENTURER_GLASSES.map((glasses, index) => (
                  <Thumb
                    key={glasses}
                    label={`Lentes variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.glasses === glasses}
                    uri={renderAdventurerPartDataUri("glasses", glasses)}
                    onSelect={() => apply({ glasses })}
                  />
                ))}
              </div>
            </Section>

            <Section title="Aretes">
              <div className={THUMB_GRID}>
                <Thumb
                  label="Sin aretes"
                  caption="Sin aretes"
                  empty
                  selected={config.earrings === "none"}
                  onSelect={() => apply({ earrings: "none" })}
                />
                {ADVENTURER_EARRINGS.map((earrings, index) => (
                  <Thumb
                    key={earrings}
                    label={`Aretes variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.earrings === earrings}
                    shape="square"
                    uri={renderAdventurerPartDataUri("earrings", earrings)}
                    onSelect={() => apply({ earrings })}
                  />
                ))}
              </div>
            </Section>

            <Section title="Detalles">
              <div className={THUMB_GRID}>
                <Thumb
                  label="Sin detalles"
                  caption="Ninguno"
                  empty
                  selected={config.features === "none"}
                  onSelect={() => apply({ features: "none" })}
                />
                {ADVENTURER_FEATURES.map((feature) => (
                  <Thumb
                    key={feature.id}
                    label={feature.label}
                    caption={feature.label}
                    selected={config.features === feature.id}
                    uri={renderAdventurerPartDataUri("features", feature.id, {
                      hairColor: config.hairColor,
                    })}
                    onSelect={() => apply({ features: feature.id })}
                  />
                ))}
              </div>
            </Section>
          </>
        )}

        {tab === "background" && (
          <SwatchRow
            label="Color de fondo"
            selectedLabel={
              ADVENTURER_BG_COLORS.find(
                (color) =>
                  color.hex.toLowerCase() ===
                  config.backgroundColor.toLowerCase()
              )?.label ?? "Sin fondo"
            }
          >
            {ADVENTURER_BG_COLORS.map((color) => (
              <ColorSwatch
                key={color.hex}
                hex={color.hex}
                label={color.label}
                group="Fondo"
                selected={
                  config.backgroundColor.toLowerCase() ===
                  color.hex.toLowerCase()
                }
                onSelect={() => apply({ backgroundColor: color.hex })}
              />
            ))}
          </SwatchRow>
        )}
      </div>

      {tab !== "background" && (
        <p className="mt-3 text-center text-[11px] leading-4 text-stone-500 dark:text-stone-400">
          Toca una pieza para cambiarla: la vista previa queda fija arriba.
        </p>
      )}
    </div>
  );
}

/* ---------- Piezas visuales ---------- */

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
        {title}
      </p>
      {children}
    </div>
  );
}

function SwatchRow({
  label,
  selectedLabel,
  children,
}: {
  label: string;
  selectedLabel?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-baseline gap-x-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-500 dark:text-stone-400">
        <span>{label}</span>
        {selectedLabel && (
          <span className="text-[11px] font-semibold normal-case tracking-normal text-stone-600 dark:text-stone-300">
            · {selectedLabel}
          </span>
        )}
      </p>
      <div className="scrollbar-none -mx-1 flex flex-wrap gap-2.5 px-1">
        {children}
      </div>
    </div>
  );
}

function PillRow({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-none -mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1">
      {children}
    </div>
  );
}

function Pill({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cx(
        "min-h-8 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition active:scale-[0.98]",
        FOCUS_RING,
        selected
          ? "bg-stone-800 text-white shadow-sm dark:bg-[#F5F2ED] dark:text-[#211F1C]"
          : "bg-stone-100 text-stone-500 hover:bg-stone-200/80 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1]"
      )}
    >
      {label}
    </button>
  );
}

function ColorSwatch({
  hex,
  label,
  group,
  selected,
  onSelect,
}: {
  hex: string;
  label: string;
  group: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const transparent = hex === "transparent";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${group}: ${label}`}
      aria-pressed={selected}
      title={label}
      className={cx(
        "h-9 w-9 shrink-0 rounded-full border border-black/10 shadow-sm transition active:scale-95 sm:h-8 sm:w-8 dark:border-white/20",
        FOCUS_RING,
        selected &&
          "ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-[#211F1C]"
      )}
      style={
        transparent
          ? {
              backgroundImage:
                "linear-gradient(45deg, #d6d3d1 25%, transparent 25%, transparent 75%, #d6d3d1 75%), linear-gradient(45deg, #d6d3d1 25%, #ffffff 25%, #ffffff 75%, #d6d3d1 75%)",
              backgroundSize: "8px 8px",
              backgroundPosition: "0 0, 4px 4px",
            }
          : { backgroundColor: `#${hex}` }
      }
    />
  );
}

function Thumb({
  uri,
  empty = false,
  shape = "wide",
  label,
  caption,
  selected,
  onSelect,
}: {
  uri?: string;
  empty?: boolean;
  shape?: "square" | "wide";
  label: string;
  caption?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      className={cx(
        "flex min-w-0 flex-col items-center gap-1 rounded-2xl border-2 p-1 transition active:scale-95",
        FOCUS_RING,
        selected
          ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/15"
          : "border-stone-200/70 bg-white hover:border-stone-300 hover:bg-stone-50 dark:border-white/[0.08] dark:bg-transparent dark:hover:border-white/20 dark:hover:bg-white/[0.06]"
      )}
    >
      <span
        className={cx(
          "flex w-full items-center justify-center overflow-hidden rounded-xl bg-[#F7F5F2] p-2 dark:bg-[#EAE5DD]",
          shape === "square" ? "aspect-square" : "aspect-[4/3]"
        )}
      >
        {empty || !uri ? (
          <Ban
            className="h-6 w-6 text-stone-500"
            aria-hidden="true"
            strokeWidth={2.2}
          />
        ) : (
          <img
            src={uri}
            alt=""
            draggable={false}
            className="h-full w-full object-contain"
          />
        )}
      </span>
      {caption && (
        <span className="w-full truncate px-0.5 pb-0.5 text-center text-[10px] font-semibold leading-tight text-stone-500 dark:text-stone-400">
          {caption}
        </span>
      )}
    </button>
  );
}
