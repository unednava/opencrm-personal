import { useMemo } from "react";
import type { MonsterMood, TaskArea } from "../../shared/types";
import {
  DEFAULT_MONSTERS_BY_AREA,
  renderClayMonsterDataUri,
} from "../lib/clayMonster";
import { cx } from "../lib/ui";

export function MonsterAvatar({
  recipe,
  area = "Trabajo",
  name,
  size = 40,
  animated = false,
  mood,
  className,
}: {
  recipe: string | null | undefined;
  area?: TaskArea;
  name?: string;
  size?: number;
  animated?: boolean;
  mood?: MonsterMood;
  className?: string;
}) {
  const effectiveRecipe = recipe || DEFAULT_MONSTERS_BY_AREA[area].recipe;
  const shouldAnimate = animated && mood !== "calm";
  const speed = mood === "rowdy" ? 1.35 : 0.95;

  const src = useMemo(
    () =>
      renderClayMonsterDataUri(effectiveRecipe, {
        animated: shouldAnimate,
        speed,
      }),
    [effectiveRecipe, shouldAnimate, speed]
  );

  return (
    <span
      className={cx("relative inline-flex shrink-0 items-center justify-center select-none", className)}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt={name ? `Monstruo ${name} (${area})` : `Monstruo de ${area}`}
        width={size}
        height={size}
        draggable={false}
        className={cx(
          "h-full w-full object-contain transition-transform duration-300",
          mood === "calm" && "opacity-90"
        )}
      />
      {mood === "calm" && size >= 32 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 -right-1 rounded-full bg-emerald-500/90 px-1 py-0.5 text-[8px] font-bold leading-none tracking-tight text-white shadow-sm dark:bg-emerald-400 dark:text-stone-950"
        >
          zzz
        </span>
      )}
    </span>
  );
}
