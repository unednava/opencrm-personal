import type { Hono } from "hono";
import type { Circle } from "../shared/types";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const MCP_PROTOCOL_VERSION = "2025-03-26";

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "crm_get_me",
    description:
      "Obtiene el perfil del dueño del CRM ('Mi perfil') y sus relaciones directas para entender referencias en primera persona ('mi mamá', 'mi pareja', 'mi hermano').",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "crm_dashboard",
    description:
      "Obtiene el panel 'Hoy' del CRM Personal: próximos cumpleaños (30 días), alertas de seguimiento, temas pendientes y estadísticas por círculo.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "crm_search_contacts",
    description:
      "Busca contactos en el CRM Personal por texto libre (nombre, apodo, ciudad, notas), círculo o etiqueta.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "Texto a buscar" },
        circle: {
          type: "string",
          enum: ["Familia", "Amigos", "Conocidos", "Trabajo"],
        },
        tag: { type: "string", description: "Nombre de etiqueta" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "crm_get_contact",
    description:
      "Obtiene la ficha completa de una persona (datos, etiquetas, gustos, regalos, charlas y relaciones) por su id o nombre.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID del contacto" },
        name: { type: "string", description: "Nombre o apodo si no conoces el ID" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "crm_create_contact",
    description: "Crea un nuevo contacto en el CRM Personal.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        nickname: { type: "string" },
        circle: {
          type: "string",
          enum: ["Familia", "Amigos", "Conocidos", "Trabajo"],
        },
        birthday: { type: "string", description: "YYYY-MM-DD o --MM-DD" },
        phone: { type: "string" },
        email: { type: "string" },
        city: { type: "string" },
        how_we_met: { type: "string" },
        ideal_contact_frequency_days: { type: "number" },
        notes: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_log_interaction",
    description:
      "Registra una charla o interacción con un contacto y actualiza su fecha de último contacto.",
    inputSchema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD (opcional, hoy por defecto)" },
        channel: { type: "string", description: "En persona, WhatsApp, Llamada, Video, Correo" },
        summary: { type: "string" },
        pending_topics: { type: "string" },
      },
      required: ["contact_id", "summary"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_add_preference",
    description: "Agrega un gusto o preferencia a un contacto.",
    inputSchema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        category: { type: "string" },
        value: { type: "string" },
        notes: { type: "string" },
      },
      required: ["contact_id", "category", "value"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_add_gift",
    description: "Registra un regalo dado, recibido o idea de regalo para un contacto.",
    inputSchema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        direction: { type: "string", enum: ["given", "received"] },
        item: { type: "string" },
        occasion: { type: "string" },
        date: { type: "string" },
        status: { type: "string", enum: ["idea", "planned", "completed"] },
        price: { type: "number" },
        notes: { type: "string" },
      },
      required: ["contact_id", "item"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_add_relationship",
    description: "Crea una relación entre dos contactos existentes.",
    inputSchema: {
      type: "object",
      properties: {
        contact_a_id: { type: "string" },
        contact_b_id: { type: "string" },
        relation_type: { type: "string" },
        notes: { type: "string" },
      },
      required: ["contact_a_id", "contact_b_id", "relation_type"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_quick_capture",
    description:
      "Analiza una nota en lenguaje natural en español (ej. 'Hoy tomé café con Sofía, le encanta el matcha, pendiente mandarle la ruta') y la guarda en el CRM.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        dry_run: {
          type: "boolean",
          description: "Si es true, solo devuelve la propuesta sin guardar cambios",
        },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_list_tasks",
    description:
      "Lista tareas del tablero Kanban filtradas opcionalmente por área (Trabajo, Personal, Proyectos), estado (todo, in_progress, waiting, done), prioridad (alta, media, baja), contacto o búsqueda.",
    inputSchema: {
      type: "object",
      properties: {
        area: { type: "string", enum: ["Trabajo", "Personal", "Proyectos"] },
        status: {
          type: "string",
          enum: ["todo", "in_progress", "waiting", "done"],
        },
        priority: { type: "string", enum: ["alta", "media", "baja"] },
        contact_id: { type: "string" },
        q: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "crm_create_task",
    description:
      "Crea una nueva tarea en el tablero Kanban (Trabajo, Personal o Proyectos), opcionalmente vinculada a un contacto.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        area: { type: "string", enum: ["Trabajo", "Personal", "Proyectos"] },
        status: {
          type: "string",
          enum: ["todo", "in_progress", "waiting", "done"],
        },
        priority: { type: "string", enum: ["alta", "media", "baja"] },
        due_date: { type: "string", description: "YYYY-MM-DD" },
        contact_id: { type: "string" },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_update_task",
    description:
      "Actualiza o mueve de columna una tarea existente en el tablero Kanban. Pasar cadena vacía en due_date o contact_id limpia el campo.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        area: { type: "string", enum: ["Trabajo", "Personal", "Proyectos"] },
        status: {
          type: "string",
          enum: ["todo", "in_progress", "waiting", "done"],
        },
        priority: { type: "string", enum: ["alta", "media", "baja"] },
        due_date: { type: "string" },
        contact_id: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_list_subscriptions",
    description:
      "Lista las suscripciones recurrentes y sus gastos, filtrables por estado o categoría.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["active", "paused", "cancelled"] },
        category: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "crm_add_subscription",
    description: "Registra una nueva suscripción mensual, anual o semanal.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string", description: "Ej. USD, VES, EUR" },
        billing_cycle: { type: "string", enum: ["weekly", "monthly", "yearly"] },
        next_billing_date: { type: "string", description: "YYYY-MM-DD" },
        category: { type: "string" },
        status: { type: "string", enum: ["active", "paused", "cancelled"] },
        payment_method: { type: "string" },
        notes: { type: "string" },
      },
      required: ["name", "amount"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_update_subscription",
    description:
      "Actualiza una suscripción existente (monto, ciclo, próximo cobro o estado: active/paused/cancelled).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string" },
        billing_cycle: { type: "string", enum: ["weekly", "monthly", "yearly"] },
        next_billing_date: { type: "string" },
        category: { type: "string" },
        status: { type: "string", enum: ["active", "paused", "cancelled"] },
        payment_method: { type: "string" },
        notes: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_list_debts",
    description:
      "Lista las deudas con contactos (quién te debe o a quién le debes), filtrables por contacto, estado o sentido.",
    inputSchema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        status: { type: "string", enum: ["open", "settled"] },
        direction: { type: "string", enum: ["owed_to_me", "owed_by_me"] },
      },
      additionalProperties: false,
    },
  },
  {
    name: "crm_add_debt",
    description:
      "Registra una deuda vinculada a un contacto (owed_to_me = me debe, owed_by_me = le debo).",
    inputSchema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        direction: { type: "string", enum: ["owed_to_me", "owed_by_me"] },
        amount: { type: "number" },
        currency: { type: "string", description: "Ej. USD, VES, EUR" },
        concept: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
        due_date: { type: "string", description: "YYYY-MM-DD" },
        notes: { type: "string" },
      },
      required: ["contact_id", "direction", "amount", "concept"],
      additionalProperties: false,
    },
  },
  {
    name: "crm_update_debt",
    description:
      "Actualiza una deuda existente (por ejemplo marcar status='settled' para saldarla o 'open' para reabrirla).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        direction: { type: "string", enum: ["owed_to_me", "owed_by_me"] },
        amount: { type: "number" },
        currency: { type: "string" },
        concept: { type: "string" },
        date: { type: "string" },
        due_date: { type: "string" },
        status: { type: "string", enum: ["open", "settled"] },
        notes: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
];

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: string | number | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * Dispatches an MCP JSON-RPC 2.0 request by calling internal API routes
 * through the same Hono app instance (with internal bypass header).
 */
export async function handleMcpJsonRpc<E extends { Bindings: Record<string, unknown> }>(
  app: Hono<E>,
  env: E["Bindings"],
  body: JsonRpcRequest,
  authForwardHeaders?: {
    authorization?: string;
    cookie?: string;
    scope?: "full" | "readonly";
  }
): Promise<{ status: number; body: Record<string, unknown> | null }> {
  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return {
      status: 400,
      body: rpcError(body?.id ?? null, -32600, "Invalid JSON-RPC 2.0 request"),
    };
  }

  const id = body.id ?? null;

  // Notifications have no id and require 202 with no body
  if (body.method.startsWith("notifications/")) {
    return { status: 202, body: null };
  }

  if (body.method === "initialize") {
    return {
      status: 200,
      body: rpcOk(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "crm-personal-mcp", version: "1.0.0" },
      }),
    };
  }

  if (body.method === "ping") {
    return { status: 200, body: rpcOk(id, {}) };
  }

  if (body.method === "tools/list") {
    return { status: 200, body: rpcOk(id, { tools: MCP_TOOLS }) };
  }

  if (body.method !== "tools/call") {
    return {
      status: 200,
      body: rpcError(id, -32601, `Method not found: ${body.method}`),
    };
  }

  const toolName = typeof body.params?.name === "string" ? body.params.name : "";
  const args =
    body.params?.arguments && typeof body.params.arguments === "object"
      ? (body.params.arguments as Record<string, unknown>)
      : {};

  const READONLY_TOOLS = new Set([
    "crm_get_me",
    "crm_dashboard",
    "crm_search_contacts",
    "crm_get_contact",
    "crm_list_tasks",
    "crm_list_subscriptions",
    "crm_list_debts",
  ]);
  if (authForwardHeaders?.scope === "readonly") {
    const allowedDryCapture =
      toolName === "crm_quick_capture" && args.dry_run === true;
    if (!READONLY_TOOLS.has(toolName) && !allowedDryCapture) {
      return {
        status: 200,
        body: rpcOk(id, {
          isError: true,
          content: [
            {
              type: "text",
              text: `Permiso denegado: el token MCP es de solo lectura y no puede ejecutar "${toolName}".`,
            },
          ],
        }),
      };
    }
  }

  const internalHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authForwardHeaders?.authorization) {
    internalHeaders["Authorization"] = authForwardHeaders.authorization;
  }
  if (authForwardHeaders?.cookie) {
    internalHeaders["Cookie"] = authForwardHeaders.cookie;
  }

  async function callApi(
    path: string,
    method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
    payload?: unknown
  ) {
    const req = new Request(`http://internal${path}`, {
      method,
      headers: internalHeaders,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    const res = await app.fetch(req, env as never);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  let result: { ok: boolean; status: number; data: unknown };

  switch (toolName) {
    case "crm_get_me": {
      const meRes = await callApi("/api/me");
      const meContact = (meRes.data as { contact?: { id?: string } | null })
        ?.contact;
      if (meRes.ok && meContact?.id) {
        result = await callApi(`/api/contacts/${meContact.id}`);
      } else {
        result = meRes;
      }
      break;
    }
    case "crm_dashboard":
      result = await callApi("/api/dashboard");
      break;
    case "crm_search_contacts": {
      const sp = new URLSearchParams();
      if (typeof args.q === "string" && args.q.trim()) sp.set("q", args.q.trim());
      if (typeof args.circle === "string" && args.circle.trim()) {
        sp.set("circle", args.circle.trim());
      }
      if (typeof args.tag === "string" && args.tag.trim()) {
        sp.set("tag", args.tag.trim());
      }
      const qs = sp.toString();
      result = await callApi(`/api/contacts${qs ? `?${qs}` : ""}`);
      break;
    }
    case "crm_get_contact": {
      let targetId = typeof args.id === "string" ? args.id.trim() : "";
      if (!targetId && typeof args.name === "string" && args.name.trim()) {
        const search = await callApi(
          `/api/contacts?q=${encodeURIComponent(args.name.trim())}`
        );
        const contacts = (search.data as { contacts?: Array<{ id: string }> })
          ?.contacts;
        if (!contacts || contacts.length === 0) {
          return {
            status: 200,
            body: rpcOk(id, {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `No se encontró ningún contacto con nombre "${args.name}".`,
                },
              ],
            }),
          };
        }
        targetId = contacts[0].id;
      }
      if (!targetId) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "Debes proporcionar id o name." }],
          }),
        };
      }
      result = await callApi(`/api/contacts/${encodeURIComponent(targetId)}`);
      break;
    }
    case "crm_create_contact":
      result = await callApi("/api/contacts", "POST", args);
      break;
    case "crm_log_interaction": {
      const contactId =
        typeof args.contact_id === "string" ? args.contact_id.trim() : "";
      if (!contactId) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "contact_id es obligatorio." }],
          }),
        };
      }
      result = await callApi(
        `/api/contacts/${encodeURIComponent(contactId)}/interactions`,
        "POST",
        args
      );
      break;
    }
    case "crm_add_preference": {
      const contactId =
        typeof args.contact_id === "string" ? args.contact_id.trim() : "";
      result = await callApi(
        `/api/contacts/${encodeURIComponent(contactId)}/preferences`,
        "POST",
        args
      );
      break;
    }
    case "crm_add_gift": {
      const contactId =
        typeof args.contact_id === "string" ? args.contact_id.trim() : "";
      result = await callApi(
        `/api/contacts/${encodeURIComponent(contactId)}/gifts`,
        "POST",
        args
      );
      break;
    }
    case "crm_add_relationship":
      result = await callApi("/api/relationships", "POST", args);
      break;
    case "crm_quick_capture": {
      const text = typeof args.text === "string" ? args.text.trim() : "";
      if (!text) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "text es obligatorio." }],
          }),
        };
      }
      const parsed = await callApi("/api/capture/parse", "POST", { text });
      if (!parsed.ok || args.dry_run === true) {
        result = parsed;
      } else {
        const proposal = (parsed.data as { proposal?: unknown })?.proposal;
        result = await callApi("/api/capture/apply", "POST", { proposal });
      }
      break;
    }
    case "crm_list_tasks": {
      const sp = new URLSearchParams();
      for (const key of ["area", "status", "priority", "contact_id", "q"]) {
        if (typeof args[key] === "string" && (args[key] as string).trim()) {
          sp.set(key, (args[key] as string).trim());
        }
      }
      const qs = sp.toString();
      result = await callApi(`/api/tasks${qs ? `?${qs}` : ""}`);
      break;
    }
    case "crm_create_task":
      result = await callApi("/api/tasks", "POST", args);
      break;
    case "crm_update_task": {
      const taskId = typeof args.id === "string" ? args.id.trim() : "";
      if (!taskId) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "id es obligatorio." }],
          }),
        };
      }
      const { id: _ignored, ...patchPayload } = args;
      result = await callApi(
        `/api/tasks/${encodeURIComponent(taskId)}`,
        "PATCH",
        patchPayload
      );
      break;
    }
    case "crm_list_subscriptions": {
      const sp = new URLSearchParams();
      for (const key of ["status", "category"]) {
        if (typeof args[key] === "string" && (args[key] as string).trim()) {
          sp.set(key, (args[key] as string).trim());
        }
      }
      const qs = sp.toString();
      result = await callApi(`/api/subscriptions${qs ? `?${qs}` : ""}`);
      break;
    }
    case "crm_add_subscription":
      result = await callApi("/api/subscriptions", "POST", args);
      break;
    case "crm_update_subscription": {
      const subId = typeof args.id === "string" ? args.id.trim() : "";
      if (!subId) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "id es obligatorio." }],
          }),
        };
      }
      const { id: _ignored, ...patchPayload } = args;
      result = await callApi(
        `/api/subscriptions/${encodeURIComponent(subId)}`,
        "PATCH",
        patchPayload
      );
      break;
    }
    case "crm_list_debts": {
      const sp = new URLSearchParams();
      for (const key of ["contact_id", "status", "direction"]) {
        if (typeof args[key] === "string" && (args[key] as string).trim()) {
          sp.set(key, (args[key] as string).trim());
        }
      }
      const qs = sp.toString();
      result = await callApi(`/api/debts${qs ? `?${qs}` : ""}`);
      break;
    }
    case "crm_add_debt":
      result = await callApi("/api/debts", "POST", args);
      break;
    case "crm_update_debt": {
      const debtId = typeof args.id === "string" ? args.id.trim() : "";
      if (!debtId) {
        return {
          status: 200,
          body: rpcOk(id, {
            isError: true,
            content: [{ type: "text", text: "id es obligatorio." }],
          }),
        };
      }
      const { id: _ignored, ...patchPayload } = args;
      result = await callApi(
        `/api/debts/${encodeURIComponent(debtId)}`,
        "PATCH",
        patchPayload
      );
      break;
    }
    default:
      return {
        status: 200,
        body: rpcError(id, -32602, `Unknown tool: ${toolName}`),
      };
  }

  return {
    status: 200,
    body: rpcOk(id, {
      isError: !result.ok,
      content: [
        {
          type: "text",
          text: JSON.stringify(result.data, null, 2),
        },
      ],
    }),
  };
}

export type { Circle };
