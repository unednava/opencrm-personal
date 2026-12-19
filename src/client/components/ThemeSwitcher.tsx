import { Monitor, Moon, Sun } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTheme, type ThemePreference } from "../lib/theme";
import { cx } from "../lib/ui";

const options: Array<{
  value: ThemePreference;
  label: string;
  title: string;
  icon: LucideIcon;
}> = [
  { value: "light", label: "Claro", title: "Tema claro", icon: Sun },
  { value: "dark", label: "Oscuro", title: "Tema oscuro", icon: Moon },
  {
    value: "system",
    label: "Auto",
    title: "Igual que el sistema",
    icon: Monitor,
  },
];

export function ThemeSwitcher({ className }: { className?: string }) {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Tema de la aplicación"
      className={cx(
        "grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-[#2A2723]",
        className
      )}
    >
      {options.map((option) => {
        const active = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.title}
            onClick={() => setPreference(option.value)}
            className={cx(
              "flex min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition",
              active
                ? "bg-white text-indigo-700 shadow-sm dark:bg-[#34302B] dark:text-indigo-300"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
            )}
          >
            <option.icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
