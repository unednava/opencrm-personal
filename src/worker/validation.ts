import type { Context } from "hono";
import { z, type ZodType } from "zod";
import {
  CIRCLES,
  DEBT_DIRECTIONS,
  DEBT_STATUSES,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../shared/types";

export function cleanOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function parseJsonBody<T>(
  c: Context,
  schema: ZodType<T>
): Promise<
  | { ok: true; data: T }
  | { ok: false; response: Response }
> {
  const raw = await c.req.json().catch(() => undefined);
  if (raw === undefined || raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      response: c.json({ error: "Cuerpo JSON inválido" }, 400),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      response: c.json(
        {
          error: first?.message || "Datos inválidos",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        400
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

const nullableTrimmed = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => cleanOptionalString(v));

const nonNegativeNumeric = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const n = typeof v === "number" ? v : v.trim() === "" ? Number.NaN : Number(v.trim());
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({
        code: "custom",
        message: "El monto debe ser un número válido mayor o igual a 0",
      });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

const positiveNumeric = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const n = typeof v === "number" ? v : v.trim() === "" ? Number.NaN : Number(v.trim());
    if (!Number.isFinite(n) || n <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "El monto debe ser mayor a 0",
      });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

export const taskCreateSchema = z.object({
  title: z
    .unknown()
    .transform((v) => cleanOptionalString(v))
    .refine((v): v is string => Boolean(v), {
      message: "El título de la tarea es obligatorio",
    }),
  description: nullableTrimmed.optional(),
  status: z.unknown().optional(),
  area: z.unknown().optional(),
  priority: z.unknown().optional(),
  due_date: nullableTrimmed.optional(),
  contact_id: nullableTrimmed.optional(),
  subtasks: z.unknown().optional(),
});

export const taskPatchSchema = z.object({
  title: z.unknown().optional(),
  description: z.unknown().optional(),
  status: z.unknown().optional(),
  area: z.unknown().optional(),
  priority: z.unknown().optional(),
  due_date: z.unknown().optional(),
  contact_id: z.unknown().optional(),
  position: z.unknown().optional(),
  subtasks: z.unknown().optional(),
});

export const taskMonsterPatchSchema = z.object({
  name: z.unknown().optional(),
  avatar_recipe: z.unknown().optional(),
});

export const subscriptionCreateSchema = z.object({
  name: z
    .unknown()
    .transform((v) => cleanOptionalString(v))
    .refine((v): v is string => Boolean(v), {
      message: "El nombre de la suscripción es obligatorio",
    }),
  amount: nonNegativeNumeric,
  currency: z.unknown().optional(),
  billing_cycle: z.unknown().optional(),
  status: z.unknown().optional(),
  category: nullableTrimmed.optional(),
  next_billing_date: nullableTrimmed.optional(),
  payment_method: nullableTrimmed.optional(),
  notes: nullableTrimmed.optional(),
});

export const subscriptionPatchSchema = z.object({
  name: z.unknown().optional(),
  amount: z.union([nonNegativeNumeric, z.undefined()]).optional(),
  currency: z.unknown().optional(),
  billing_cycle: z.unknown().optional(),
  status: z.unknown().optional(),
  category: z.unknown().optional(),
  next_billing_date: z.unknown().optional(),
  payment_method: z.unknown().optional(),
  notes: z.unknown().optional(),
});

export const debtCreateSchema = z.object({
  contact_id: z
    .unknown()
    .transform((v) => cleanOptionalString(v))
    .refine((v): v is string => Boolean(v), {
      message: "El contacto es obligatorio",
    }),
  direction: z.enum(DEBT_DIRECTIONS as [string, ...string[]], {
    error: "Dirección inválida (usa 'owed_to_me' o 'owed_by_me')",
  }),
  amount: positiveNumeric,
  concept: z
    .unknown()
    .transform((v) => cleanOptionalString(v))
    .refine((v): v is string => Boolean(v), {
      message: "El concepto es obligatorio",
    }),
  currency: z.unknown().optional(),
  date: nullableTrimmed.optional(),
  due_date: nullableTrimmed.optional(),
  status: z.unknown().optional(),
  paid_amount: z.unknown().optional(),
  settled_at: nullableTrimmed.optional(),
  notes: nullableTrimmed.optional(),
});

export const debtPatchSchema = z.object({
  direction: z.unknown().optional(),
  amount: z.union([positiveNumeric, z.undefined()]).optional(),
  concept: z.unknown().optional(),
  currency: z.unknown().optional(),
  date: z.unknown().optional(),
  due_date: z.unknown().optional(),
  status: z.unknown().optional(),
  paid_amount: z.unknown().optional(),
  settled_at: z.unknown().optional(),
  notes: z.unknown().optional(),
});

export const debtPaymentSchema = z.object({
  amount: z
    .union([z.number(), z.string()])
    .transform((v, ctx) => {
      const n = typeof v === "number" ? v : v.trim() === "" ? Number.NaN : Number(v.trim());
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "El monto del abono debe ser mayor a 0",
        });
        return z.NEVER;
      }
      return Math.round(n * 100) / 100;
    }),
  date: nullableTrimmed.optional(),
  note: nullableTrimmed.optional(),
});

export const contactCreateSchema = z
  .object({
    name: z
      .unknown()
      .transform((v) => cleanOptionalString(v))
      .refine((v): v is string => Boolean(v), {
        message: "El nombre es obligatorio",
      }),
    circle: z.enum(CIRCLES as [string, ...string[]]).catch("Amigos"),
  })
  .passthrough();

export const passkeyRegisterVerifySchema = z.object({
  id: z.string().min(8, "ID de credencial inválido").max(512),
  name: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => cleanOptionalString(v)?.slice(0, 60) ?? "Mi dispositivo"),
  clientDataJSON: z.string().min(16, "clientDataJSON inválido"),
  authenticatorData: z.string().min(32, "authenticatorData inválido"),
  publicKey: z.string().min(32, "Clave pública inválida"),
  publicKeyAlgorithm: z.number().int().optional(),
  transports: z.array(z.string().max(32)).max(8).optional(),
});

export const passkeyLoginVerifySchema = z.object({
  id: z.string().min(8, "ID de credencial inválido").max(512),
  clientDataJSON: z.string().min(16, "clientDataJSON inválido"),
  authenticatorData: z.string().min(32, "authenticatorData inválido"),
  signature: z.string().min(16, "Firma WebAuthn inválida"),
});

export {
  CIRCLES,
  DEBT_DIRECTIONS,
  DEBT_STATUSES,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
};
