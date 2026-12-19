import { useState, type ReactNode } from "react";
import { Loader2, Save, Shuffle } from "lucide-react";
import type { TaskArea, TaskMonster } from "../../shared/types";
import { TASK_AREAS } from "../../shared/types";
import {
  CLAY_BODIES,
  CLAY_BODY_COLORS,
  CLAY_BG_COLORS,
  CLAY_EYES,
  CLAY_MOUTHS,
  CLAY_PATTERNS,
  CLAY_TOPS,
  DEFAULT_MONSTERS_BY_AREA,
  emitTasksMonstersChanged,
  parseClayMonsterRecipe,
  randomClayMonsterConfig,
  serializeClayMonsterRecipe,
  type ClayMonsterConfig,
} from "../lib/clayMonster";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { MonsterAvatar } from "./MonsterAvatar";
import { Modal } from "./Modal";

interface MonsterDraft {
  name: string;
  config: ClayMonsterConfig;
}

const AREA_TONE: Record<TaskArea, string> = {
  Trabajo: "bg-indigo-50/80 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/25",
  Personal:
    "bg-emerald-50/80 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/25",
  Proyectos:
    "bg-violet-50/80 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400/25",
};

const SECTION_LABEL =
  "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500";

function draftFor(monsters: TaskMonster[], area: TaskArea): MonsterDraft {
  const monster = monsters.find((item) => item.area === area);
  return {
    name: monster?.name ?? DEFAULT_MONSTERS_BY_AREA[area].name,
    config: parseClayMonsterRecipe(monster?.avatar_recipe, area),
  };
}

function buildDrafts(monsters: TaskMonster[]): Record<TaskArea, MonsterDraft> {
  return {
    Trabajo: draftFor(monsters, "Trabajo"),
    Personal: draftFor(monsters, "Personal"),
    Proyectos: draftFor(monsters, "Proyectos"),
  };
}

export function MonsterCustomizerModal({
  monsters,
  initialArea,
  onClose,
  onUpdated,
}: {
  monsters: TaskMonster[];
  initialArea?: TaskArea;
  onClose: () => void;
  onUpdated: (monster: TaskMonster) => void;
}) {
  const toast = useToast();
  const [activeArea, setActiveArea] = useState<TaskArea>(
    initialArea ?? "Trabajo"
  );
  const [drafts, setDrafts] = useState<Record<TaskArea, MonsterDraft>>(() =>
    buildDrafts(monsters)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft = drafts[activeArea];
  const recipe = serializeClayMonsterRecipe(draft.config);
  const trimmedName = draft.name.trim();
  const canSave = trimmedName.length > 0 && !saving;

  function patchDraft(patch: Partial<ClayMonsterConfig>) {
    setError(null);
    setDrafts((previous) => ({
      ...previous,
      [activeArea]: {
        ...previous[activeArea],
        config: { ...previous[activeArea].config, ...patch },
      },
    }));
  }

  function patchName(name: string) {
    setError(null);
    setDrafts((previous) => ({
      ...previous,
      [activeArea]: { ...previous[activeArea], name },
    }));
  }

  function handleRandomize() {
    setError(null);
    setDrafts((previous) => ({
      ...previous,
      [activeArea]: {
        ...previous[activeArea],
        config: randomClayMonsterConfig(`${activeArea}-${Date.now()}`),
      },
    }));
  }

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api.updateTaskMonster(activeArea, {
        name: trimmedName,
        avatar_recipe: serializeClayMonsterRecipe(draft.config),
      });
      setDrafts((previous) => ({
        ...previous,
        [activeArea]: {
          name: result.monster.name,
          config: parseClayMonsterRecipe(
            result.monster.avatar_recipe,
            activeArea
          ),
        },
      }));
      emitTasksMonstersChanged();
      onUpdated(result.monster);
      toast.success("Monstruo actualizado");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar el monstruo"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Personalizar monstruos"
      subtitle="Cambia el nombre y el aspecto de cada monstruo."
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex items-center justify-between gap-3">
          {error ? (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </p>
          ) : (
            <p className="hidden text-[11px] text-stone-400 sm:block">
              Cada categoría tiene su propio monstruo.
            </p>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Listo
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!canSave}
              className={btnPrimary}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Guardar monstruo
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Pestañas por categoría */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-stone-100/80 p-1 dark:bg-white/[0.06]">
          {TASK_AREAS.map((area) => {
            const selected = area === activeArea;
            return (
              <button
                key={area}
                type="button"
                onClick={() => setActiveArea(area)}
                aria-pressed={selected}
                className={cx(
                  "flex min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-2 sm:text-[12px]",
                  selected
                    ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                )}
              >
                <MonsterAvatar
                  recipe={serializeClayMonsterRecipe(drafts[area].config)}
                  area={area}
                  size={22}
                  mood="restless"
                />
                <span className="truncate">{area}</span>
              </button>
            );
          })}
        </div>

        {/* Vista previa */}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-stone-200/80 bg-gradient-to-b from-stone-50 to-white p-4 dark:border-white/[0.08] dark:from-[#2A2723]/60 dark:to-[#211F1C] sm:flex-row sm:items-center">
          <MonsterAvatar
            recipe={recipe}
            area={activeArea}
            name={trimmedName || undefined}
            size={112}
            animated
          />
          <div className="w-full min-w-0 flex-1 space-y-2">
            <span
              className={cx(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1",
                AREA_TONE[activeArea]
              )}
            >
              {activeArea}
            </span>
            <label className="block min-w-0">
              <span className={SECTION_LABEL}>Nombre del monstruo</span>
              <input
                value={draft.name}
                onChange={(event) => patchName(event.target.value)}
                maxLength={40}
                placeholder="Ej. Burocratín"
                className={cx(inputCls, "text-base sm:text-sm")}
              />
            </label>
            <button
              type="button"
              onClick={handleRandomize}
              className={cx(btnSecondary, "w-full justify-center text-xs")}
            >
              <Shuffle className="h-3.5 w-3.5" />
              Aleatorizar
            </button>
          </div>
        </div>

        {/* Rasgos */}
        <div className="space-y-3.5">
          <TraitRow label="Cuerpo">
            {CLAY_BODIES.map((item) => (
              <TraitChip
                key={item.id}
                label={item.label}
                active={draft.config.body === item.id}
                onClick={() => patchDraft({ body: item.id })}
              />
            ))}
          </TraitRow>

          <TraitRow label="Ojos">
            {CLAY_EYES.map((item) => (
              <TraitChip
                key={item.id}
                label={item.label}
                active={draft.config.eyes === item.id}
                onClick={() => patchDraft({ eyes: item.id })}
              />
            ))}
          </TraitRow>

          <TraitRow label="Boca">
            {CLAY_MOUTHS.map((item) => (
              <TraitChip
                key={item.id}
                label={item.label}
                active={draft.config.mouth === item.id}
                onClick={() => patchDraft({ mouth: item.id })}
              />
            ))}
          </TraitRow>

          <TraitRow label="Cabeza / Accesorios">
            <TraitChip
              label="Sin accesorio"
              active={draft.config.top === "none"}
              onClick={() => patchDraft({ top: "none" })}
            />
            {CLAY_TOPS.map((item) => (
              <TraitChip
                key={item.id}
                label={item.label}
                active={draft.config.top === item.id}
                onClick={() => patchDraft({ top: item.id })}
              />
            ))}
          </TraitRow>

          <TraitRow label="Patrón">
            <TraitChip
              label="Sin patrón"
              active={draft.config.pattern === "none"}
              onClick={() => patchDraft({ pattern: "none" })}
            />
            {CLAY_PATTERNS.map((item) => (
              <TraitChip
                key={item.id}
                label={item.label}
                active={draft.config.pattern === item.id}
                onClick={() => patchDraft({ pattern: item.id })}
              />
            ))}
          </TraitRow>

          <ColorRow
            label="Color de cuerpo"
            value={draft.config.bodyColor}
            onChange={(hex) => patchDraft({ bodyColor: hex })}
          />

          <ColorRow
            label="Color de acento"
            value={draft.config.accentColor}
            onChange={(hex) => patchDraft({ accentColor: hex })}
          />

          <ColorRow
            label="Fondo"
            value={draft.config.backgroundColor}
            allowTransparent
            onChange={(hex) => patchDraft({ backgroundColor: hex })}
          />
        </div>
      </div>
    </Modal>
  );
}

function TraitRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <span className={SECTION_LABEL}>{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function TraitChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.97]",
        active
          ? "border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm dark:border-indigo-400/60 dark:bg-indigo-500/20 dark:text-indigo-200"
          : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:text-stone-300 dark:hover:border-white/20 dark:hover:text-[#F5F2ED]"
      )}
    >
      {label}
    </button>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  allowTransparent = false,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  allowTransparent?: boolean;
}) {
  const palette = allowTransparent ? CLAY_BG_COLORS : CLAY_BODY_COLORS;
  return (
    <div>
      <span className={SECTION_LABEL}>{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {palette.map((item) => {
          const selected = value.toLowerCase() === item.hex.toLowerCase();
          const isTransparent = item.hex === "transparent";
          return (
            <button
              key={item.hex}
              type="button"
              onClick={() => onChange(item.hex)}
              title={item.label}
              aria-label={item.label}
              aria-pressed={selected}
              className={cx(
                "h-7 w-7 rounded-full border transition active:scale-95",
                selected
                  ? "border-transparent ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-[#211F1C]"
                  : "border-stone-200 hover:scale-105 dark:border-white/[0.12]"
              )}
              style={{
                background: isTransparent
                  ? "repeating-linear-gradient(45deg, #e7e5e4, #e7e5e4 3px, #ffffff 3px, #ffffff 6px)"
                  : `#${item.hex}`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
