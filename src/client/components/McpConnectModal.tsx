import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  KeyRound,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AuthStatus } from "../../shared/types";
import { btnSecondary, cx } from "../lib/ui";
import { Modal } from "./Modal";

const MCP_CAPABILITIES: Array<{
  name: string;
  label: string;
  description: string;
}> = [
  {
    name: "crm_dashboard",
    label: "Panel Hoy",
    description: "Cumpleaños, alertas, pendientes y resumen.",
  },
  {
    name: "crm_search_contacts",
    label: "Buscar contactos",
    description: "Por nombre, ciudad, círculo o etiqueta.",
  },
  {
    name: "crm_get_contact",
    label: "Ficha completa",
    description: "Datos, gustos, charlas, regalos y relaciones.",
  },
  {
    name: "crm_create_contact",
    label: "Crear contacto",
    description: "Alta con círculo, etiquetas y datos clave.",
  },
  {
    name: "crm_log_interaction",
    label: "Registrar charla",
    description: "Historial con temas pendientes.",
  },
  {
    name: "crm_add_preference",
    label: "Añadir gusto",
    description: "Preferencias por categoría.",
  },
  {
    name: "crm_add_gift",
    label: "Añadir regalo",
    description: "Dado, recibido o idea pendiente.",
  },
  {
    name: "crm_add_relationship",
    label: "Crear relación",
    description: "Vínculos entre dos contactos.",
  },
  {
    name: "crm_quick_capture",
    label: "Captura natural",
    description: "Convierte una nota en datos del CRM.",
  },
  {
    name: "crm_list_tasks",
    label: "Listar tareas",
    description: "Filtra el tablero por área, estado o prioridad.",
  },
  {
    name: "crm_create_task",
    label: "Crear tarea",
    description: "Nueva tarea con área, prioridad y contacto.",
  },
  {
    name: "crm_update_task",
    label: "Mover tarea",
    description: "Actualiza o mueve una tarea de columna.",
  },
  {
    name: "crm_list_subscriptions",
    label: "Listar suscripciones",
    description: "Gastos recurrentes por estado o categoría.",
  },
  {
    name: "crm_add_subscription",
    label: "Crear suscripción",
    description: "Alta mensual, anual o semanal con su gasto.",
  },
  {
    name: "crm_update_subscription",
    label: "Editar suscripción",
    description: "Monto, ciclo, próximo cobro o pausarla.",
  },
  {
    name: "crm_list_debts",
    label: "Listar deudas",
    description: "Quién te debe y a quién le debes.",
  },
  {
    name: "crm_add_debt",
    label: "Registrar deuda",
    description: "Deuda vinculada a un contacto, en cualquier moneda.",
  },
  {
    name: "crm_update_debt",
    label: "Saldar deuda",
    description: "Marca saldada, reabre o corrige una deuda.",
  },
];

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy method.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

function CopyButton({
  text,
  label = "Copiar",
  dark = false,
}: {
  text: string;
  label?: string;
  dark?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyToClipboard(text);
        setCopied(ok);
        setFailed(!ok);
      }}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition",
        dark
          ? "bg-white/10 dark:bg-[#211F1C]/10 text-stone-100 hover:bg-white/20 dark:hover:bg-[#211F1C]/20"
          : "bg-white dark:bg-[#211F1C] text-stone-600 dark:text-stone-300 ring-1 ring-inset ring-stone-200 dark:ring-white/[0.08] hover:bg-stone-50 dark:hover:bg-[#2A2723]/60",
        failed && "text-rose-300"
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" />
      ) : failed ? (
        <AlertTriangle className="h-3.5 w-3.5" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {copied ? "Copiado" : failed ? "No se pudo" : label}
    </button>
  );
}

function StatusCard({
  icon: Icon,
  label,
  configured,
  configuredText,
  pendingText,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  configured: boolean;
  configuredText: string;
  pendingText: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-3">
      <div className="flex items-center gap-2">
        <span
          className={cx(
            "grid h-8 w-8 place-items-center rounded-xl",
            configured
              ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
              : "bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300"
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">{label}</p>
          <p
            className={cx(
              "text-xs font-bold",
              configured ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"
            )}
          >
            {configured ? configuredText : pendingText}
          </p>
        </div>
      </div>
      {hint && (
        <p className="mt-2 text-[11px] leading-4 text-stone-400">{hint}</p>
      )}
    </div>
  );
}

export function McpConnectModal({
  status,
  onClose,
}: {
  status: AuthStatus;
  onClose: () => void;
}) {
  const endpoint = `${window.location.origin}/mcp`;
  const snippet = `{
  "mcpServers": {
    "crm-personal": {
      "url": "${endpoint}",
      "headers": {
        "Authorization": "Bearer <TU_API_TOKEN>"
      }
    }
  }
}`;
  const commands = [
    "wrangler secret put APP_PASSWORD",
    "wrangler secret put API_TOKEN",
  ].join("\n");

  return (
    <Modal
      title="Conectar IA (MCP)"
      subtitle="Usa tu CRM desde ChatGPT, Claude u otro cliente MCP."
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={btnSecondary}>
            Listo
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <StatusCard
            icon={ShieldCheck}
            label="Contraseña web"
            configured={status.auth_enabled}
            configuredText="Activa"
            pendingText="Sin configurar"
            hint={
              status.auth_enabled
                ? "La web pide contraseña al abrir."
                : "Configura APP_PASSWORD para proteger la web."
            }
          />
          <StatusCard
            icon={KeyRound}
            label="Token MCP"
            configured={status.mcp_token_configured}
            configuredText="Configurado"
            pendingText="Sin configurar"
            hint={
              status.mcp_token_configured
                ? "Las IAs se autentican con Bearer."
                : "Necesario para conectar clientes MCP."
            }
          />
          <StatusCard
            icon={Sparkles}
            label="Workers AI"
            configured={status.ai_enabled}
            configuredText="Disponible"
            pendingText="Analizador local"
            hint={
              status.ai_enabled
                ? "Las notas libres se interpretan con IA."
                : "Si no está disponible, se usa el analizador local."
            }
          />
        </div>

        {!status.mcp_token_configured && (
          <div className="flex gap-2 rounded-2xl border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2.5 text-xs leading-5 text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Todavía no hay un token MCP configurado. Define{" "}
              <code className="rounded bg-amber-100 dark:bg-amber-500/20 px-1 font-mono">
                API_TOKEN
              </code>{" "}
              para que las IAs puedan conectarse.
            </p>
          </div>
        )}

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
              <Server className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
              Endpoint MCP
            </h3>
            <CopyButton text={endpoint} label="Copiar URL" />
          </div>
          <code className="mt-2 block break-all rounded-xl bg-stone-900 px-3 py-2.5 font-mono text-xs text-stone-100">
            {endpoint}
          </code>
          <p className="mt-2 text-[11px] leading-4 text-stone-400">
            Es la URL base del servidor MCP de este CRM. El cliente debe enviar
            el token como <code className="font-mono">Authorization: Bearer</code>.
          </p>
        </section>

        <section className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white dark:bg-[#211F1C] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
              <Bot className="h-4 w-4 text-violet-600 dark:text-violet-300" />
              Configuración para tu cliente MCP
            </h3>
            <CopyButton text={snippet} label="Copiar JSON" />
          </div>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] leading-5 text-stone-100">
            <code>{snippet}</code>
          </pre>
          <p className="mt-2 text-[11px] leading-4 text-stone-400">
            Pega este bloque en la configuración de servidores MCP de tu cliente
            y sustituye <code className="font-mono">&lt;TU_API_TOKEN&gt;</code>{" "}
            por el token real.
          </p>
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
              Capacidades disponibles
            </h3>
            <span className="rounded-full bg-stone-100 dark:bg-[#2A2723] px-2 py-0.5 text-[10px] font-bold text-stone-500 dark:text-stone-400">
              {MCP_CAPABILITIES.length} herramientas
            </span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {MCP_CAPABILITIES.map((capability) => (
              <div
                key={capability.name}
                className="flex gap-2 rounded-xl border border-stone-100 dark:border-white/[0.08] bg-stone-50/60 dark:bg-[#2A2723]/10 p-2.5"
              >
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-800 dark:text-[#F5F2ED]">
                    {capability.label}
                  </p>
                  <p className="text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                    {capability.description}
                  </p>
                  <code className="mt-0.5 block truncate font-mono text-[10px] text-stone-400">
                    {capability.name}
                  </code>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-stone-900 p-4 text-stone-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Terminal className="h-4 w-4 text-indigo-300" />
              Configura los secretos
            </h3>
            <CopyButton text={commands} label="Copiar comandos" dark />
          </div>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-black/30 p-3 font-mono text-[11px] leading-5 text-indigo-100">
            <code>{commands}</code>
          </pre>
          <p className="mt-2 text-[11px] leading-4 text-stone-400">
            Ejecútalos en la carpeta del proyecto y luego despliega con{" "}
            <code className="font-mono">wrangler deploy</code>. En local puedes
            probar con un archivo <code className="font-mono">.dev.vars</code>.
          </p>
        </section>
      </div>
    </Modal>
  );
}
