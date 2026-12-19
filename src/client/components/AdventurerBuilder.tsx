import { useMemo, useState, type ReactNode } from "react";
import {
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
  renderAdventurerDataUri,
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

const SMALL_BTN = cx(btnSecondary, "px-2.5 py-1.5 text-xs");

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
        <p className="mt-1.5 text-[11px] leading-4 text-stone-400 dark:text-stone-500">
          Construye un retrato propio o deja las iniciales en su lugar.
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-stone-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[#211F1C]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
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
              "px-2.5 py-1.5 text-xs text-stone-500 dark:text-stone-400"
            )}
          >
            <UserRound className="h-3.5 w-3.5" />
            Usar iniciales
          </button>
        </div>
      </div>

      <div className="relative mt-2.5 min-w-0 max-w-full">
        <div
          role="tablist"
          aria-label="Categorías del avatar"
          className="scrollbar-none grid min-w-0 max-w-full grid-cols-4 gap-1 sm:flex sm:gap-0.5 sm:overflow-x-auto sm:pr-4"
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
                  "inline-flex min-w-0 items-center justify-center gap-1 rounded-full px-1 py-1.5 text-[10px] font-semibold transition active:scale-[0.98] sm:shrink-0 sm:justify-start sm:gap-1.5 sm:px-2.5 sm:text-[11px]",
                  selected
                    ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
                    : "bg-stone-100 text-stone-500 hover:bg-stone-200/80 hover:text-stone-800 dark:bg-white/[0.06] dark:text-stone-300 dark:hover:bg-white/[0.1] dark:hover:text-[#F5F2ED]"
                )}
              >
                <item.icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-5 bg-gradient-to-l from-white to-transparent sm:block dark:from-[#211F1C]"
        />
      </div>

      <div className="mt-3 space-y-3">
        {tab === "hair" && (
          <>
            <SwatchRow label="Color de pelo">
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
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                <Thumb
                  label="Sin pelo"
                  selected={config.hair === "none"}
                  uri={renderAdventurerDataUri({ ...config, hair: "none" })}
                  onSelect={() => apply({ hair: "none" })}
                />
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto pr-1">
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
                  {(hairFilter === "long"
                    ? ADVENTURER_HAIR_LONG
                    : ADVENTURER_HAIR_SHORT
                  ).map((hair, index) => (
                    <Thumb
                      key={hair}
                      label={`${
                        hairFilter === "long" ? "Pelo largo" : "Pelo corto"
                      } ${index + 1}`}
                      selected={config.hair === hair}
                      uri={renderAdventurerDataUri({ ...config, hair })}
                      onSelect={() => apply({ hair })}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === "face" && (
          <>
            <SwatchRow label="Tono de piel">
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

            <div className="max-h-48 overflow-y-auto pr-1">
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
                {facePart === "eyes" &&
                  ADVENTURER_EYES.map((eyes, index) => (
                    <Thumb
                      key={eyes}
                      label={`Ojos variante ${index + 1}`}
                      selected={config.eyes === eyes}
                      uri={renderAdventurerDataUri({ ...config, eyes })}
                      onSelect={() => apply({ eyes })}
                    />
                  ))}
                {facePart === "eyebrows" &&
                  ADVENTURER_EYEBROWS.map((eyebrows, index) => (
                    <Thumb
                      key={eyebrows}
                      label={`Cejas variante ${index + 1}`}
                      selected={config.eyebrows === eyebrows}
                      uri={renderAdventurerDataUri({ ...config, eyebrows })}
                      onSelect={() => apply({ eyebrows })}
                    />
                  ))}
                {facePart === "mouth" &&
                  ADVENTURER_MOUTHS.map((mouth, index) => (
                    <Thumb
                      key={mouth}
                      label={`Boca variante ${index + 1}`}
                      selected={config.mouth === mouth}
                      uri={renderAdventurerDataUri({ ...config, mouth })}
                      onSelect={() => apply({ mouth })}
                    />
                  ))}
              </div>
            </div>
          </>
        )}

        {tab === "accessories" && (
          <>
            <Section title="Lentes">
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                <Thumb
                  label="Sin lentes"
                  caption="Sin lentes"
                  selected={config.glasses === "none"}
                  uri={renderAdventurerDataUri({ ...config, glasses: "none" })}
                  onSelect={() => apply({ glasses: "none" })}
                />
                {ADVENTURER_GLASSES.map((glasses, index) => (
                  <Thumb
                    key={glasses}
                    label={`Lentes variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.glasses === glasses}
                    uri={renderAdventurerDataUri({ ...config, glasses })}
                    onSelect={() => apply({ glasses })}
                  />
                ))}
              </div>
            </Section>

            <Section title="Aretes">
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                <Thumb
                  label="Sin aretes"
                  caption="Sin aretes"
                  selected={config.earrings === "none"}
                  uri={renderAdventurerDataUri({
                    ...config,
                    earrings: "none",
                  })}
                  onSelect={() => apply({ earrings: "none" })}
                />
                {ADVENTURER_EARRINGS.map((earrings, index) => (
                  <Thumb
                    key={earrings}
                    label={`Aretes variante ${index + 1}`}
                    caption={`${index + 1}`}
                    selected={config.earrings === earrings}
                    uri={renderAdventurerDataUri({ ...config, earrings })}
                    onSelect={() => apply({ earrings })}
                  />
                ))}
              </div>
            </Section>

            <Section title="Detalles">
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                <Thumb
                  label="Sin detalles"
                  caption="Ninguno"
                  selected={config.features === "none"}
                  uri={renderAdventurerDataUri({ ...config, features: "none" })}
                  onSelect={() => apply({ features: "none" })}
                />
                {ADVENTURER_FEATURES.map((feature) => (
                  <Thumb
                    key={feature.id}
                    label={feature.label}
                    caption={feature.label}
                    selected={config.features === feature.id}
                    uri={renderAdventurerDataUri({
                      ...config,
                      features: feature.id,
                    })}
                    onSelect={() => apply({ features: feature.id })}
                  />
                ))}
              </div>
            </Section>
          </>
        )}

        {tab === "background" && (
          <SwatchRow label="Color de fondo">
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

      <p className="mt-3 text-[11px] leading-4 text-stone-400 dark:text-stone-500">
        {tab === "background" &&
          `Fondo: ${
            ADVENTURER_BG_COLORS.find(
              (color) =>
                color.hex.toLowerCase() ===
                config.backgroundColor.toLowerCase()
            )?.label ?? "Sin fondo"
          }`}
        {tab !== "background" &&
          "Toca cualquier opción para verla al instante en la vista previa."}
      </p>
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
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
        {title}
      </p>
      {children}
    </div>
  );
}

function SwatchRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
        {label}
      </p>
      <div className="scrollbar-none -mx-1 flex flex-wrap gap-2 px-1">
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
        "shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition active:scale-[0.98]",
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
        "h-7 w-7 shrink-0 rounded-full border border-black/10 shadow-sm transition active:scale-95 dark:border-white/20",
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
  label,
  caption,
  selected,
  onSelect,
}: {
  uri: string;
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
        "flex min-w-0 flex-col items-center gap-0.5 rounded-xl border p-0.5 transition active:scale-95",
        selected
          ? "border-indigo-500 ring-2 ring-indigo-500 dark:border-indigo-400"
          : "border-stone-200/70 hover:bg-stone-100 dark:border-white/[0.08] dark:hover:bg-white/[0.06]"
      )}
    >
      <img
        src={uri}
        alt=""
        draggable={false}
        className="h-10 w-10 rounded-lg"
      />
      {caption && (
        <span className="w-full truncate px-0.5 text-center text-[9px] font-medium leading-tight text-stone-500 dark:text-stone-400">
          {caption}
        </span>
      )}
    </button>
  );
}
