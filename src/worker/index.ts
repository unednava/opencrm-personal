import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import {
  CIRCLES,
  type CaptureApplyResult,
  type CaptureProposal,
  type Circle,
  type Contact,
  type ContactDetail,
  type DashboardData,
  type Debt,
  type FollowUpAlert,
  type Gift,
  type GiftStage,
  type GiftStatus,
  type GraphData,
  type GraphEdge,
  type GraphNode,
  type Interaction,
  type OwnerProfileSummary,
  type PendingTopicItem,
  type Preference,
  type Relationship,
  type Subscription,
  type Tag,
  type TaskArea,
  type TaskPriority,
  type UpcomingBirthday,
} from "../shared/types";
import {
  getClientCountry,
  getClientIp,
  getMcpAccessScope,
  getWebAccessScope,
  recordSecurityEvent,
  type AuthEnv,
} from "./auth";
import {
  parseCaptureWithAiFallback,
  type OwnerCaptureContext,
  type WorkersAiBinding,
} from "./capture";
import { resolveRoleRelativeToViewer } from "../shared/ownerRelations";
import { handleMcpJsonRpc, MCP_TOOLS } from "./mcp";
import { handleImportBackup, handleImportContacts } from "./import";
import { registerFinanceRoutes } from "./finance";
import { getHabitsTodaySummary, registerHabitsRoutes } from "./habits";
import { registerSecurityRoutes } from "./securityRoutes";
import { registerBackupRoutes } from "./backup";
import {
  hydrateTaskRow,
  isValidTaskArea,
  isValidTaskPriority,
  registerTasksRoutes,
  type RawTaskRow,
} from "./routes/tasksRoutes";
import {
  advanceBillingDate,
  hydrateDebtRow,
  normalizeDebtRow,
  registerSubscriptionsDebtsRoutes,
  type RawDebtRow,
} from "./routes/subscriptionsDebtsRoutes";
import { contactCreateSchema, parseJsonBody } from "./validation";

export { advanceBillingDate };

export interface Env extends AuthEnv {
  DB: D1Database;
  ASSETS?: Fetcher;
  AI?: WorkersAiBinding;
}

const app = new Hono<{ Bindings: Env }>();

const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "http://localhost:8787",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:8787",
]);

function isAllowedOrigin(origin: string, requestUrl: string): boolean {
  try {
    const reqOrigin = new URL(requestUrl).origin;
    if (origin === reqOrigin) return true;
  } catch {
    // ignore
  }
  return ALLOWED_ORIGINS.has(origin);
}

function isCrossSiteBrowserMutation(c: Context): boolean {
  const hasBearer = Boolean(c.req.header("Authorization"));
  if (hasBearer) return false;
  const origin = c.req.header("Origin");
  if (origin && !isAllowedOrigin(origin, c.req.url)) {
    return true;
  }
  const secFetchSite = c.req.header("Sec-Fetch-Site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return true;
  }
  return false;
}

// Cabeceras de seguridad defensivas en todas las respuestas
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  c.header(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self'",
      "object-src 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
    ].join("; ")
  );
  const url = new URL(c.req.url);
  if (
    url.protocol === "https:" ||
    c.req.header("x-forwarded-proto") === "https"
  ) {
    c.header(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
});

// CORS restringido al mismo origen y orígenes permitidos
app.use(
  "/api/*",
  cors({
    origin: (origin, c) =>
      origin && isAllowedOrigin(origin, c.req.url) ? origin : "",
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

// Protect all /api/* routes except /api/health and public /api/auth/* endpoints
app.use("/api/*", async (c, next) => {
  const path = c.req.path;
  const isMutation =
    c.req.method === "POST" ||
    c.req.method === "PUT" ||
    c.req.method === "PATCH" ||
    c.req.method === "DELETE";

  // Validación anti-CSRF por Origin + Sec-Fetch-Site en mutaciones desde navegador (sin Bearer)
  if (isMutation && isCrossSiteBrowserMutation(c)) {
    return c.json({ error: "Origen no permitido" }, 403);
  }

  if (
    path === "/api/health" ||
    path === "/api/auth/status" ||
    path === "/api/auth/login" ||
    path === "/api/auth/logout" ||
    path === "/api/auth/passkeys/login/options" ||
    path === "/api/auth/passkeys/login/verify"
  ) {
    return next();
  }
  const scope = await getWebAccessScope(c, c.env);
  if (!scope) {
    return c.json({ error: "Autenticación requerida" }, 401);
  }
  if (scope === "readonly" && isMutation && path !== "/api/capture/parse") {
    return c.json(
      { error: "Token de solo lectura: operación de escritura no permitida" },
      403
    );
  }
  return next();
});

// ---------- Helpers ----------

function isValidCircle(value: unknown): value is Circle {
  return typeof value === "string" && (CIRCLES as string[]).includes(value);
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const MAX_AVATAR_DATA_URL_LENGTH = 250_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_DICEBEAR_RE = /^dicebear:adventurer(?:\?[A-Za-z0-9=&,_-]{0,900})?$/;
const PROTOCOL_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function sanitizeAvatar(
  value: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  const cleaned = cleanString(value);
  if (!cleaned) return { ok: true, value: null };

  if (cleaned.toLowerCase().startsWith("dicebear:")) {
    if (!SAFE_DICEBEAR_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Formato de avatar DiceBear no válido",
      };
    }
    return { ok: true, value: cleaned };
  }

  if (cleaned.toLowerCase().startsWith("data:")) {
    if (cleaned.length > MAX_AVATAR_DATA_URL_LENGTH) {
      return {
        ok: false,
        error: "La imagen del avatar es demasiado grande (máximo ~180 KB)",
      };
    }
    if (!SAFE_DATA_IMAGE_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Formato de imagen de avatar no permitido (usa PNG, JPG, WebP o GIF)",
      };
    }
    return { ok: true, value: cleaned };
  }

  if (PROTOCOL_RE.test(cleaned)) {
    if (!/^https:\/\//i.test(cleaned) || cleaned.length > 2048) {
      return {
        ok: false,
        error: "La URL del avatar debe usar https:// seguro",
      };
    }
    return { ok: true, value: cleaned };
  }

  if (cleaned.length > 32) {
    return {
      ok: false,
      error: "El avatar debe ser un avatar personalizado, emoji corto, URL https:// o imagen válida",
    };
  }
  return { ok: true, value: cleaned };
}

function parsePositiveInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

function parseNonNegativeNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeDaysUntilBirthday(
  birthday: string,
  todayStr: string
): { daysUntil: number; turningAge: number | null } | null {
  // Accepts YYYY-MM-DD or --MM-DD
  const match = /^(?:(\d{4})-|--)(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    birthday.trim()
  );
  if (!match) return null;
  const birthYear = match[1] ? Number(match[1]) : null;
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Validate calendar date (use leap year 2000 so Feb 29 is allowed)
  const checkDate = new Date(Date.UTC(2000, month - 1, day));
  if (checkDate.getUTCMonth() !== month - 1 || checkDate.getUTCDate() !== day) {
    return null;
  }

  const [ty, tm, td] = todayStr.split("-").map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);

  const birthdayUtcForYear = (year: number): number => {
    const d = new Date(Date.UTC(year, month - 1, day));
    // Handle Feb 29 on non-leap years by using Feb 28
    if (month === 2 && day === 29 && d.getUTCMonth() !== 1) {
      return Date.UTC(year, 1, 28);
    }
    return d.getTime();
  };

  let nextYear = ty;
  let candidateUtc = birthdayUtcForYear(nextYear);
  if (candidateUtc < todayUtc) {
    nextYear += 1;
    candidateUtc = birthdayUtcForYear(nextYear);
  }

  const daysUntil = Math.round((candidateUtc - todayUtc) / 86_400_000);
  const turningAge = birthYear !== null ? nextYear - birthYear : null;
  return { daysUntil, turningAge };
}

function daysBetween(olderDateStr: string, newerDateStr: string): number | null {
  const older = Date.parse(olderDateStr.slice(0, 10) + "T00:00:00Z");
  const newer = Date.parse(newerDateStr.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(older) || Number.isNaN(newer)) return null;
  return Math.round((newer - older) / 86_400_000);
}

async function syncContactTags(
  db: D1Database,
  contactId: string,
  tagNames: string[]
): Promise<void> {
  await db
    .prepare("DELETE FROM contact_tags WHERE contact_id = ?")
    .bind(contactId)
    .run();

  const deduped = new Map<string, string>();
  for (const raw of tagNames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!deduped.has(key)) deduped.set(key, trimmed);
  }
  const normalized = Array.from(deduped.values());

  for (const name of normalized) {
    let existing = await db
      .prepare("SELECT id FROM tags WHERE lower(name) = lower(?)")
      .bind(name)
      .first<{ id: string }>();

    if (!existing) {
      const tagId = crypto.randomUUID();
      await db
        .prepare("INSERT INTO tags (id, name) VALUES (?, ?)")
        .bind(tagId, name)
        .run();
      existing = { id: tagId };
    }

    await db
      .prepare(
        "INSERT OR IGNORE INTO contact_tags (contact_id, tag_id) VALUES (?, ?)"
      )
      .bind(contactId, existing.id)
      .run();
  }
}

async function getTagsForContacts(
  db: D1Database,
  contactIds: string[]
): Promise<Map<string, Tag[]>> {
  const map = new Map<string, Tag[]>();
  if (contactIds.length === 0) return map;

  const placeholders = contactIds.map(() => "?").join(",");
  const { results } = await db
    .prepare(
      `SELECT ct.contact_id, t.id, t.name, t.color
       FROM contact_tags ct
       JOIN tags t ON t.id = ct.tag_id
       WHERE ct.contact_id IN (${placeholders})
       ORDER BY t.name ASC`
    )
    .bind(...contactIds)
    .all<{ contact_id: string; id: string; name: string; color: string }>();

  for (const row of results) {
    const list = map.get(row.contact_id) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    map.set(row.contact_id, list);
  }
  return map;
}

type RawContactRow = Omit<Contact, "is_me"> & { is_me?: number | boolean | null };

function normalizeContactRow(row: RawContactRow): Contact {
  return {
    ...row,
    is_me: Boolean(row.is_me),
  };
}

async function getOwnerContext(db: D1Database): Promise<{
  me: Contact | null;
  relationsByContactId: Map<string, string>;
  captureContext: OwnerCaptureContext | null;
}> {
  let meRow: RawContactRow | null = null;
  try {
    meRow = await db
      .prepare("SELECT * FROM contacts WHERE is_me = 1 LIMIT 1")
      .first<RawContactRow>();
  } catch {
    // Compatibilidad si una BD en memoria de pruebas antiguas no ha aplicado 0006.
    return { me: null, relationsByContactId: new Map(), captureContext: null };
  }

  if (!meRow) {
    return { me: null, relationsByContactId: new Map(), captureContext: null };
  }

  const me = normalizeContactRow(meRow);
  const { results: relRows } = await db
    .prepare(
      `SELECT r.contact_a_id, r.contact_b_id, r.relation_type,
              o.id AS other_id, o.name AS other_name
       FROM relationships r
       JOIN contacts o ON o.id = CASE
         WHEN r.contact_a_id = ? THEN r.contact_b_id
         ELSE r.contact_a_id
       END
       WHERE r.contact_a_id = ? OR r.contact_b_id = ?`
    )
    .bind(me.id, me.id, me.id)
    .all<{
      contact_a_id: string;
      contact_b_id: string;
      relation_type: string;
      other_id: string;
      other_name: string;
    }>();

  const relationsByContactId = new Map<string, string>();
  const relations: OwnerCaptureContext["relations"] = [];
  for (const row of relRows) {
    const role = resolveRoleRelativeToViewer({
      contact_a_id: row.contact_a_id,
      contact_b_id: row.contact_b_id,
      relation_type: row.relation_type,
      viewerId: me.id,
    });
    if (!relationsByContactId.has(row.other_id)) {
      relationsByContactId.set(row.other_id, role);
    }
    relations.push({
      contactId: row.other_id,
      contactName: row.other_name,
      role,
    });
  }

  return {
    me,
    relationsByContactId,
    captureContext: {
      meId: me.id,
      meName: me.name,
      relations,
    },
  };
}

// ---------- Health ----------

app.get("/api/health", async (c) => {
  try {
    await c.env.DB.prepare("SELECT 1 as ok").first();
    return c.json({ ok: true, service: "crm-personal", db: "connected" });
  } catch (err) {
    return c.json(
      { ok: false, error: "Database unavailable", detail: String(err) },
      500
    );
  }
});

// ---------- Auth & Security ----------

registerSecurityRoutes(app);

// ---------- Owner Profile ("Mi perfil") ----------

app.get("/api/me", async (c) => {
  const [{ me }, openCountRow, habitsToday] = await Promise.all([
    getOwnerContext(c.env.DB),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tasks WHERE status != 'done'"
    ).first<{ count: number }>(),
    getHabitsTodaySummary(c.env.DB, todayISO()),
  ]);

  return c.json({
    contact: me,
    open_tasks_count: Number(openCountRow?.count ?? 0),
    habits_today: habitsToday,
  });
});

app.post("/api/contacts/:id/me", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<RawContactRow>();

  if (!existing) {
    return c.json({ error: "Contacto no encontrado" }, 404);
  }

  const body = await c.req.json().catch(() => ({}));
  const setAsMe = body?.is_me !== false;
  const now = new Date().toISOString();

  if (setAsMe) {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE contacts SET is_me = 0 WHERE is_me = 1"),
      c.env.DB.prepare(
        "UPDATE contacts SET is_me = 1, updated_at = ? WHERE id = ?"
      ).bind(now, id),
    ]);
  } else {
    await c.env.DB.prepare(
      "UPDATE contacts SET is_me = 0, updated_at = ? WHERE id = ?"
    )
      .bind(now, id)
      .run();
  }

  const updated = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<RawContactRow>();
  const tagMap = await getTagsForContacts(c.env.DB, [id]);

  return c.json({
    contact: {
      ...normalizeContactRow(updated!),
      tags: tagMap.get(id) ?? [],
    },
  });
});

// ---------- Dashboard ("Hoy") ----------

app.get("/api/dashboard", async (c) => {
  const today = todayISO();
  const { results: rawContacts } = await c.env.DB.prepare(
    "SELECT * FROM contacts ORDER BY name ASC"
  ).all<RawContactRow>();
  const contacts = rawContacts.map(normalizeContactRow);

  const meContact = contacts.find((ct) => ct.is_me) ?? null;
  const meSummary: OwnerProfileSummary | null = meContact
    ? {
        id: meContact.id,
        name: meContact.name,
        nickname: meContact.nickname,
        avatar: meContact.avatar,
        circle: meContact.circle,
      }
    : null;

  const otherContacts = contacts.filter((ct) => !ct.is_me);

  const byCircle: Record<Circle, number> = {
    Familia: 0,
    Amigos: 0,
    Conocidos: 0,
    Trabajo: 0,
  };

  const upcomingBirthdays: UpcomingBirthday[] = [];
  const followUpAlerts: FollowUpAlert[] = [];

  for (const contact of otherContacts) {
    if (isValidCircle(contact.circle)) {
      byCircle[contact.circle] += 1;
    }

    if (contact.birthday) {
      const bday = computeDaysUntilBirthday(contact.birthday, today);
      if (bday && bday.daysUntil <= 30) {
        upcomingBirthdays.push({
          id: contact.id,
          name: contact.name,
          nickname: contact.nickname,
          avatar: contact.avatar,
          circle: contact.circle,
          birthday: contact.birthday,
          days_until: bday.daysUntil,
          turning_age: bday.turningAge,
        });
      }
    }

    if (
      contact.ideal_contact_frequency_days &&
      contact.ideal_contact_frequency_days > 0
    ) {
      if (!contact.last_contact_at) {
        followUpAlerts.push({
          id: contact.id,
          name: contact.name,
          nickname: contact.nickname,
          avatar: contact.avatar,
          circle: contact.circle,
          ideal_contact_frequency_days: contact.ideal_contact_frequency_days,
          last_contact_at: null,
          days_since_contact: null,
          days_overdue: contact.ideal_contact_frequency_days,
        });
      } else {
        const diff = daysBetween(contact.last_contact_at, today);
        if (diff !== null && diff >= contact.ideal_contact_frequency_days) {
          followUpAlerts.push({
            id: contact.id,
            name: contact.name,
            nickname: contact.nickname,
            avatar: contact.avatar,
            circle: contact.circle,
            ideal_contact_frequency_days: contact.ideal_contact_frequency_days,
            last_contact_at: contact.last_contact_at,
            days_since_contact: diff,
            days_overdue: diff - contact.ideal_contact_frequency_days,
          });
        }
      }
    }
  }

  upcomingBirthdays.sort((a, b) => a.days_until - b.days_until);
  followUpAlerts.sort((a, b) => b.days_overdue - a.days_overdue);

  const [
    { results: pendingRows },
    openCountRow,
    { results: dueTaskRows },
    activeSubsCountRow,
    { results: upcomingSubRows },
    openDebtsCountRow,
    { results: openDebtRows },
  ] = await Promise.all([
    c.env.DB.prepare(
      `SELECT i.id AS interaction_id, i.contact_id, c.name AS contact_name, c.circle, i.date, i.pending_topics
       FROM interactions i
       JOIN contacts c ON c.id = i.contact_id
       WHERE i.pending_topics IS NOT NULL AND trim(i.pending_topics) != ''
       ORDER BY i.date DESC
       LIMIT 10`
    ).all<PendingTopicItem>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM tasks WHERE status != 'done'"
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT t.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM tasks t
       LEFT JOIN contacts c ON c.id = t.contact_id
       WHERE t.status != 'done'
       ORDER BY
         CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END ASC,
         t.due_date ASC,
         CASE t.priority WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END ASC,
         t.position ASC
       LIMIT 8`
    ).all<RawTaskRow>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM subscriptions WHERE status = 'active'"
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT * FROM subscriptions
       WHERE status = 'active'
       ORDER BY
         CASE WHEN next_billing_date IS NULL THEN 1 ELSE 0 END ASC,
         next_billing_date ASC,
         name ASC
       LIMIT 6`
    ).all<Subscription>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM debts WHERE status = 'open'"
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT d.*,
              c.name AS contact_name, c.nickname AS contact_nickname,
              c.avatar AS contact_avatar, c.circle AS contact_circle
       FROM debts d
       LEFT JOIN contacts c ON c.id = d.contact_id
       WHERE d.status = 'open'
       ORDER BY
         CASE WHEN d.due_date IS NULL THEN 1 ELSE 0 END ASC,
         d.due_date ASC,
         d.date DESC
       LIMIT 10`
    ).all<RawDebtRow>(),
  ]);

  const payload: DashboardData = {
    today,
    me: meSummary,
    stats: {
      total_contacts: otherContacts.length,
      by_circle: byCircle,
      overdue_count: followUpAlerts.length,
      upcoming_birthdays_count: upcomingBirthdays.length,
      open_tasks_count: Number(openCountRow?.count ?? 0),
      active_subscriptions_count: Number(activeSubsCountRow?.count ?? 0),
      open_debts_count: Number(openDebtsCountRow?.count ?? 0),
    },
    upcoming_birthdays: upcomingBirthdays,
    follow_up_alerts: followUpAlerts,
    pending_topics: pendingRows,
    due_tasks: dueTaskRows.map(hydrateTaskRow),
    upcoming_subscriptions: upcomingSubRows,
    open_debts: openDebtRows.map(hydrateDebtRow),
  };

  return c.json(payload);
});

// ---------- Tags ----------

app.get("/api/tags", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.name, t.color, COUNT(ct.contact_id) AS count
     FROM tags t
     LEFT JOIN contact_tags ct ON ct.tag_id = t.id
     GROUP BY t.id
     ORDER BY t.name ASC`
  ).all<Tag>();
  return c.json({ tags: results });
});

// ---------- Contacts CRUD ----------

app.get("/api/contacts", async (c) => {
  const q = cleanString(c.req.query("q"));
  const circle = cleanString(c.req.query("circle"));
  const tag = cleanString(c.req.query("tag"));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q) {
    const like = `%${q}%`;
    conditions.push(
      "(c.name LIKE ? OR c.nickname LIKE ? OR c.city LIKE ? OR c.email LIKE ? OR c.notes LIKE ?)"
    );
    params.push(like, like, like, like, like);
  }

  if (circle && isValidCircle(circle)) {
    conditions.push("c.circle = ?");
    params.push(circle);
  }

  if (tag) {
    conditions.push(
      `EXISTS (
        SELECT 1 FROM contact_tags ct
        JOIN tags t ON t.id = ct.tag_id
        WHERE ct.contact_id = c.id AND lower(t.name) = lower(?)
      )`
    );
    params.push(tag);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const [{ results }, ownerCtx] = await Promise.all([
    c.env.DB.prepare(
      `SELECT c.* FROM contacts c ${where} ORDER BY c.name ASC`
    )
      .bind(...params)
      .all<RawContactRow>(),
    getOwnerContext(c.env.DB),
  ]);

  const tagMap = await getTagsForContacts(
    c.env.DB,
    results.map((r) => r.id)
  );

  const contacts = results.map((row) => {
    const normalized = normalizeContactRow(row);
    return {
      ...normalized,
      me_relation: normalized.is_me
        ? null
        : (ownerCtx.relationsByContactId.get(normalized.id) ?? null),
      tags: tagMap.get(normalized.id) ?? [],
    };
  });

  return c.json({ contacts });
});

app.post("/api/contacts", async (c) => {
  const parsed = await parseJsonBody(c, contactCreateSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data as Record<string, unknown>;

  const name = parsed.data.name;

  const avatarCheck = sanitizeAvatar(body.avatar);
  if (!avatarCheck.ok) {
    return c.json({ error: avatarCheck.error }, 400);
  }

  const circle: Circle = isValidCircle(body.circle) ? body.circle : "Amigos";
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO contacts (
      id, name, nickname, avatar, circle, birthday, phone, email, city,
      how_we_met, ideal_contact_frequency_days, last_contact_at, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      name,
      cleanString(body.nickname),
      avatarCheck.value,
      circle,
      cleanString(body.birthday),
      cleanString(body.phone),
      cleanString(body.email),
      cleanString(body.city),
      cleanString(body.how_we_met),
      parsePositiveInt(body.ideal_contact_frequency_days),
      cleanString(body.last_contact_at),
      cleanString(body.notes),
      now,
      now
    )
    .run();

  if (Array.isArray(body.tags)) {
    await syncContactTags(
      c.env.DB,
      id,
      body.tags.filter((t: unknown): t is string => typeof t === "string")
    );
  }

  const created = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<Contact>();
  const tagMap = await getTagsForContacts(c.env.DB, [id]);

  return c.json({ contact: { ...created, tags: tagMap.get(id) ?? [] } }, 201);
});

app.get("/api/contacts/:id", async (c) => {
  const id = c.req.param("id");
  const contact = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<Contact>();

  if (!contact) {
    return c.json({ error: "Contacto no encontrado" }, 404);
  }

  const isMeContact = Boolean(
    (contact as Contact & { is_me?: number | boolean }).is_me
  );

  const [tagMap, prefsRes, giftsRes, interRes, relRes, debtsRes, ownerCtx] = await Promise.all([
    getTagsForContacts(c.env.DB, [id]),
    c.env.DB.prepare(
      "SELECT * FROM preferences WHERE contact_id = ? ORDER BY category ASC, value ASC"
    )
      .bind(id)
      .all<Preference>(),
    isMeContact
      ? c.env.DB.prepare(
          `SELECT g.*,
                  CASE WHEN g.contact_id = ? THEN NULL ELSE c.name END AS contact_name,
                  CASE WHEN g.contact_id = ? THEN NULL ELSE c.avatar END AS contact_avatar,
                  CASE WHEN g.contact_id = ? THEN NULL ELSE c.circle END AS contact_circle
           FROM gifts g
           LEFT JOIN contacts c ON c.id = g.contact_id
           ORDER BY COALESCE(g.date, g.created_at) DESC`
        )
          .bind(id, id, id)
          .all<Gift>()
      : c.env.DB.prepare(
          "SELECT * FROM gifts WHERE contact_id = ? ORDER BY COALESCE(date, created_at) DESC"
        )
          .bind(id)
          .all<Gift>(),
    c.env.DB.prepare(
      "SELECT * FROM interactions WHERE contact_id = ? ORDER BY date DESC, created_at DESC"
    )
      .bind(id)
      .all<Interaction>(),
    c.env.DB.prepare(
      `SELECT r.*,
              o.id AS other_id, o.name AS other_name, o.nickname AS other_nickname,
              o.avatar AS other_avatar, o.circle AS other_circle
       FROM relationships r
       JOIN contacts o ON o.id = CASE
         WHEN r.contact_a_id = ? THEN r.contact_b_id
         ELSE r.contact_a_id
       END
       WHERE r.contact_a_id = ? OR r.contact_b_id = ?
       ORDER BY o.name ASC`
    )
      .bind(id, id, id)
      .all<{
        id: string;
        contact_a_id: string;
        contact_b_id: string;
        relation_type: string;
        notes: string | null;
        created_at: string;
        other_id: string;
        other_name: string;
        other_nickname: string | null;
        other_avatar: string | null;
        other_circle: Circle;
      }>(),
    c.env.DB.prepare(
      `SELECT * FROM debts
       WHERE contact_id = ?
       ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END ASC, date DESC, created_at DESC`
    )
      .bind(id)
      .all<Debt>(),
    getOwnerContext(c.env.DB),
  ]);

  const relationships: Relationship[] = relRes.results.map((row) => ({
    id: row.id,
    contact_a_id: row.contact_a_id,
    contact_b_id: row.contact_b_id,
    relation_type: row.relation_type,
    notes: row.notes,
    created_at: row.created_at,
    other_contact: {
      id: row.other_id,
      name: row.other_name,
      nickname: row.other_nickname,
      avatar: row.other_avatar,
      circle: row.other_circle,
    },
  }));

  const normalized = normalizeContactRow(contact as RawContactRow);
  const detail: ContactDetail = {
    ...normalized,
    me_relation: normalized.is_me
      ? null
      : (ownerCtx.relationsByContactId.get(normalized.id) ?? null),
    tags: tagMap.get(id) ?? [],
    preferences: prefsRes.results,
    gifts: giftsRes.results.map(normalizeGiftRow),
    interactions: interRes.results.map(normalizeInteractionRow),
    relationships,
    debts: debtsRes.results.map(normalizeDebtRow),
  };

  return c.json({ contact: detail });
});

app.patch("/api/contacts/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<Contact>();

  if (!existing) {
    return c.json({ error: "Contacto no encontrado" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Cuerpo JSON inválido" }, 400);
  }

  const name =
    body.name !== undefined ? cleanString(body.name) : existing.name;
  if (!name) {
    return c.json({ error: "El nombre no puede estar vacío" }, 400);
  }

  let avatarValue = existing.avatar;
  if (body.avatar !== undefined) {
    const avatarCheck = sanitizeAvatar(body.avatar);
    if (!avatarCheck.ok) {
      return c.json({ error: avatarCheck.error }, 400);
    }
    avatarValue = avatarCheck.value;
  }

  const circle =
    body.circle !== undefined
      ? isValidCircle(body.circle)
        ? body.circle
        : existing.circle
      : existing.circle;

  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE contacts SET
      name = ?, nickname = ?, avatar = ?, circle = ?, birthday = ?,
      phone = ?, email = ?, city = ?, how_we_met = ?,
      ideal_contact_frequency_days = ?, last_contact_at = ?, notes = ?,
      updated_at = ?
     WHERE id = ?`
  )
    .bind(
      name,
      body.nickname !== undefined
        ? cleanString(body.nickname)
        : existing.nickname,
      avatarValue,
      circle,
      body.birthday !== undefined
        ? cleanString(body.birthday)
        : existing.birthday,
      body.phone !== undefined ? cleanString(body.phone) : existing.phone,
      body.email !== undefined ? cleanString(body.email) : existing.email,
      body.city !== undefined ? cleanString(body.city) : existing.city,
      body.how_we_met !== undefined
        ? cleanString(body.how_we_met)
        : existing.how_we_met,
      body.ideal_contact_frequency_days !== undefined
        ? parsePositiveInt(body.ideal_contact_frequency_days)
        : existing.ideal_contact_frequency_days,
      body.last_contact_at !== undefined
        ? cleanString(body.last_contact_at)
        : existing.last_contact_at,
      body.notes !== undefined ? cleanString(body.notes) : existing.notes,
      now,
      id
    )
    .run();

  if (Array.isArray(body.tags)) {
    await syncContactTags(
      c.env.DB,
      id,
      body.tags.filter((t: unknown): t is string => typeof t === "string")
    );
  }

  const updated = await c.env.DB.prepare("SELECT * FROM contacts WHERE id = ?")
    .bind(id)
    .first<Contact>();
  const tagMap = await getTagsForContacts(c.env.DB, [id]);

  return c.json({ contact: { ...updated, tags: tagMap.get(id) ?? [] } });
});

app.delete("/api/contacts/:id", async (c) => {
  const id = c.req.param("id");
  const result = await c.env.DB.prepare("DELETE FROM contacts WHERE id = ?")
    .bind(id)
    .run();

  if (!result.meta.changes) {
    return c.json({ error: "Contacto no encontrado" }, 404);
  }
  return c.json({ deleted: true, id });
});

// ---------- Preferences ----------

app.post("/api/contacts/:id/preferences", async (c) => {
  const contactId = c.req.param("id");
  const exists = await c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
    .bind(contactId)
    .first();
  if (!exists) return c.json({ error: "Contacto no encontrado" }, 404);

  const body = await c.req.json().catch(() => null);
  const category = cleanString(body?.category);
  const value = cleanString(body?.value);
  if (!category || !value) {
    return c.json({ error: "Categoría y valor son obligatorios" }, 400);
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    "INSERT INTO preferences (id, contact_id, category, value, notes) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(id, contactId, category, value, cleanString(body?.notes))
    .run();

  const pref = await c.env.DB.prepare("SELECT * FROM preferences WHERE id = ?")
    .bind(id)
    .first<Preference>();
  return c.json({ preference: pref }, 201);
});

app.patch("/api/preferences/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT * FROM preferences WHERE id = ?"
  )
    .bind(id)
    .first<Preference>();
  if (!existing) {
    return c.json({ error: "Preferencia no encontrada" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Cuerpo inválido" }, 400);
  }

  const category =
    body.category !== undefined ? cleanString(body.category) : existing.category;
  const value =
    body.value !== undefined ? cleanString(body.value) : existing.value;
  const notes =
    body.notes !== undefined ? cleanString(body.notes) : existing.notes;

  if (!category || !value) {
    return c.json({ error: "Categoría y valor son obligatorios" }, 400);
  }
  if (category.length > 80 || value.length > 200 || (notes && notes.length > 500)) {
    return c.json({ error: "El texto supera el límite permitido" }, 400);
  }

  await c.env.DB.prepare(
    "UPDATE preferences SET category = ?, value = ?, notes = ? WHERE id = ?"
  )
    .bind(category, value, notes, id)
    .run();

  const updated = await c.env.DB.prepare(
    "SELECT * FROM preferences WHERE id = ?"
  )
    .bind(id)
    .first<Preference>();
  return c.json({ preference: updated });
});

app.delete("/api/preferences/:id", async (c) => {
  const id = c.req.param("id");
  const res = await c.env.DB.prepare("DELETE FROM preferences WHERE id = ?")
    .bind(id)
    .run();
  if (!res.meta.changes) {
    return c.json({ error: "Preferencia no encontrada" }, 404);
  }
  return c.json({ deleted: true, id });
});

// ---------- Gifts ----------

const VALID_GIFT_STAGES = new Set<GiftStage>([
  "wishlist",
  "cart",
  "purchased",
  "wrapped",
  "delivered",
]);

function stageToStatus(stage: GiftStage): GiftStatus {
  if (stage === "wishlist") return "idea";
  if (stage === "delivered") return "completed";
  return "planned";
}

function statusToStage(status: GiftStatus): GiftStage {
  if (status === "idea") return "wishlist";
  if (status === "planned") return "purchased";
  return "delivered";
}

function sanitizeGiftUrl(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  const cleaned = cleanString(raw);
  if (!cleaned) return null;
  if (cleaned.length > 500) return undefined;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function sanitizeReactionRating(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 5) return undefined;
  return num;
}

function normalizeGiftRow(row: Gift): Gift {
  const stage: GiftStage =
    row.stage && VALID_GIFT_STAGES.has(row.stage)
      ? row.stage
      : statusToStage(row.status);
  return {
    ...row,
    stage,
    store_name: row.store_name ?? null,
    store_url: row.store_url ?? null,
    reaction_rating: row.reaction_rating ?? null,
    reaction_note: row.reaction_note ?? null,
  };
}

app.post("/api/contacts/:id/gifts", async (c) => {
  const contactId = c.req.param("id");
  const exists = await c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
    .bind(contactId)
    .first();
  if (!exists) return c.json({ error: "Contacto no encontrado" }, 404);

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Cuerpo inválido" }, 400);
  }
  const item = cleanString(body.item);
  if (!item) {
    return c.json({ error: "El artículo del regalo es obligatorio" }, 400);
  }

  const direction =
    body.direction === "received" ? "received" : "given";

  let status: GiftStatus =
    body.status === "idea" || body.status === "planned"
      ? body.status
      : "completed";
  let stage: GiftStage = statusToStage(status);

  if (body.stage !== undefined && body.stage !== null) {
    if (typeof body.stage !== "string" || !VALID_GIFT_STAGES.has(body.stage as GiftStage)) {
      return c.json({ error: "Etapa de regalo inválida" }, 400);
    }
    stage = body.stage as GiftStage;
    status = stageToStatus(stage);
  }

  const storeName = cleanString(body.store_name);
  if (storeName && storeName.length > 100) {
    return c.json({ error: "El nombre de la tienda supera el límite" }, 400);
  }
  const storeUrl = sanitizeGiftUrl(body.store_url);
  if (storeUrl === undefined) {
    return c.json(
      { error: "El enlace de tienda debe empezar por http:// o https://" },
      400
    );
  }
  const reactionRating = sanitizeReactionRating(body.reaction_rating);
  if (reactionRating === undefined) {
    return c.json({ error: "La calificación debe ser un entero entre 1 y 5" }, 400);
  }
  const reactionNote = cleanString(body.reaction_note);
  if (reactionNote && reactionNote.length > 300) {
    return c.json({ error: "La nota de reacción supera el límite" }, 400);
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO gifts (id, contact_id, direction, item, occasion, date, status, stage, price, notes, store_name, store_url, reaction_rating, reaction_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      contactId,
      direction,
      item,
      cleanString(body.occasion),
      cleanString(body.date),
      status,
      stage,
      parseNonNegativeNumber(body.price),
      cleanString(body.notes),
      storeName,
      storeUrl,
      reactionRating,
      reactionNote
    )
    .run();

  const gift = await c.env.DB.prepare("SELECT * FROM gifts WHERE id = ?")
    .bind(id)
    .first<Gift>();
  return c.json({ gift: gift ? normalizeGiftRow(gift) : null }, 201);
});

app.patch("/api/gifts/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT * FROM gifts WHERE id = ?")
    .bind(id)
    .first<Gift>();
  if (!existing) return c.json({ error: "Regalo no encontrado" }, 404);

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Cuerpo inválido" }, 400);
  }
  const item = body.item !== undefined ? cleanString(body.item) : existing.item;
  if (!item) return c.json({ error: "El artículo no puede estar vacío" }, 400);

  let nextContactId = existing.contact_id;
  if (body.contact_id !== undefined) {
    const requestedContactId = cleanString(body.contact_id);
    if (!requestedContactId) {
      return c.json({ error: "Contacto inválido" }, 400);
    }
    const targetContact = await c.env.DB.prepare(
      "SELECT id FROM contacts WHERE id = ?"
    )
      .bind(requestedContactId)
      .first();
    if (!targetContact) {
      return c.json({ error: "Contacto no encontrado" }, 404);
    }
    nextContactId = requestedContactId;
  }

  const direction =
    body.direction === "given" || body.direction === "received"
      ? body.direction
      : existing.direction;

  let status: GiftStatus = existing.status;
  let stage: GiftStage =
    existing.stage && VALID_GIFT_STAGES.has(existing.stage)
      ? existing.stage
      : statusToStage(existing.status);

  if (body.stage !== undefined) {
    if (
      typeof body.stage !== "string" ||
      !VALID_GIFT_STAGES.has(body.stage as GiftStage)
    ) {
      return c.json({ error: "Etapa de regalo inválida" }, 400);
    }
    stage = body.stage as GiftStage;
    status = stageToStatus(stage);
  } else if (
    body.status === "idea" ||
    body.status === "planned" ||
    body.status === "completed"
  ) {
    status = body.status;
    stage = statusToStage(status);
  }

  const storeName =
    body.store_name !== undefined
      ? cleanString(body.store_name)
      : (existing.store_name ?? null);
  if (storeName && storeName.length > 100) {
    return c.json({ error: "El nombre de la tienda supera el límite" }, 400);
  }

  let storeUrl: string | null = existing.store_url ?? null;
  if (body.store_url !== undefined) {
    const parsedUrl = sanitizeGiftUrl(body.store_url);
    if (parsedUrl === undefined) {
      return c.json(
        { error: "El enlace de tienda debe empezar por http:// o https://" },
        400
      );
    }
    storeUrl = parsedUrl;
  }

  let reactionRating: number | null = existing.reaction_rating ?? null;
  if (body.reaction_rating !== undefined) {
    const parsedRating = sanitizeReactionRating(body.reaction_rating);
    if (parsedRating === undefined) {
      return c.json(
        { error: "La calificación debe ser un entero entre 1 y 5" },
        400
      );
    }
    reactionRating = parsedRating;
  }

  const reactionNote =
    body.reaction_note !== undefined
      ? cleanString(body.reaction_note)
      : (existing.reaction_note ?? null);
  if (reactionNote && reactionNote.length > 300) {
    return c.json({ error: "La nota de reacción supera el límite" }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE gifts
     SET contact_id = ?, direction = ?, item = ?, occasion = ?, date = ?, status = ?, stage = ?, price = ?, notes = ?, store_name = ?, store_url = ?, reaction_rating = ?, reaction_note = ?
     WHERE id = ?`
  )
    .bind(
      nextContactId,
      direction,
      item,
      body.occasion !== undefined ? cleanString(body.occasion) : existing.occasion,
      body.date !== undefined ? cleanString(body.date) : existing.date,
      status,
      stage,
      body.price !== undefined ? parseNonNegativeNumber(body.price) : existing.price,
      body.notes !== undefined ? cleanString(body.notes) : existing.notes,
      storeName,
      storeUrl,
      reactionRating,
      reactionNote,
      id
    )
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM gifts WHERE id = ?")
    .bind(id)
    .first<Gift>();
  return c.json({ gift: updated ? normalizeGiftRow(updated) : null });
});

app.delete("/api/gifts/:id", async (c) => {
  const id = c.req.param("id");
  const res = await c.env.DB.prepare("DELETE FROM gifts WHERE id = ?")
    .bind(id)
    .run();
  if (!res.meta.changes) {
    return c.json({ error: "Regalo no encontrado" }, 404);
  }
  return c.json({ deleted: true, id });
});

// ---------- Interactions (Charlas) ----------

type RawInteractionRow = Omit<Interaction, "speaker" | "pending_done"> & {
  speaker?: string | null;
  pending_done?: number | boolean | null;
};

function normalizeInteractionRow(row: RawInteractionRow): Interaction {
  return {
    ...row,
    speaker: row.speaker === "contact" ? "contact" : "me",
    pending_done: Boolean(row.pending_done),
  };
}

app.post("/api/contacts/:id/interactions", async (c) => {
  const contactId = c.req.param("id");
  const contact = await c.env.DB.prepare(
    "SELECT id, last_contact_at FROM contacts WHERE id = ?"
  )
    .bind(contactId)
    .first<{ id: string; last_contact_at: string | null }>();
  if (!contact) return c.json({ error: "Contacto no encontrado" }, 404);

  const body = await c.req.json().catch(() => null);
  const summary = cleanString(body?.summary);
  if (!summary) {
    return c.json({ error: "El resumen de la charla es obligatorio" }, 400);
  }

  const date = cleanString(body?.date) ?? todayISO();
  const channel = cleanString(body?.channel) ?? "En persona";
  const pendingTopics = cleanString(body?.pending_topics);
  const speaker = body?.speaker === "contact" ? "contact" : "me";
  const pendingDone = body?.pending_done ? 1 : 0;
  const id = crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO interactions (id, contact_id, date, channel, summary, pending_topics, speaker, pending_done)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, contactId, date, channel, summary, pendingTopics, speaker, pendingDone)
    .run();

  if (!contact.last_contact_at || date > contact.last_contact_at) {
    await c.env.DB.prepare(
      "UPDATE contacts SET last_contact_at = ?, updated_at = ? WHERE id = ?"
    )
      .bind(date, new Date().toISOString(), contactId)
      .run();
  }

  const interaction = await c.env.DB.prepare(
    "SELECT * FROM interactions WHERE id = ?"
  )
    .bind(id)
    .first<RawInteractionRow>();
  return c.json(
    { interaction: interaction ? normalizeInteractionRow(interaction) : null },
    201
  );
});

app.patch("/api/interactions/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT * FROM interactions WHERE id = ?"
  )
    .bind(id)
    .first<RawInteractionRow>();
  if (!existing) return c.json({ error: "Interacción no encontrada" }, 404);

  const body = await c.req.json().catch(() => null);
  const summary =
    body?.summary !== undefined ? cleanString(body.summary) : existing.summary;
  if (!summary) {
    return c.json({ error: "El resumen no puede estar vacío" }, 400);
  }

  const newDate =
    body?.date !== undefined ? cleanString(body.date) ?? existing.date : existing.date;
  const speaker =
    body?.speaker === "contact" || body?.speaker === "me"
      ? body.speaker
      : existing.speaker === "contact"
        ? "contact"
        : "me";
  const pendingDone =
    body?.pending_done !== undefined
      ? body.pending_done
        ? 1
        : 0
      : existing.pending_done
        ? 1
        : 0;

  await c.env.DB.prepare(
    `UPDATE interactions SET date = ?, channel = ?, summary = ?, pending_topics = ?, speaker = ?, pending_done = ?
     WHERE id = ?`
  )
    .bind(
      newDate,
      body?.channel !== undefined ? cleanString(body.channel) : existing.channel,
      summary,
      body?.pending_topics !== undefined
        ? cleanString(body.pending_topics)
        : existing.pending_topics,
      speaker,
      pendingDone,
      id
    )
    .run();

  if (newDate !== existing.date) {
    const latest = await c.env.DB.prepare(
      "SELECT MAX(date) AS max_date FROM interactions WHERE contact_id = ?"
    )
      .bind(existing.contact_id)
      .first<{ max_date: string | null }>();
    await c.env.DB.prepare(
      "UPDATE contacts SET last_contact_at = ?, updated_at = ? WHERE id = ?"
    )
      .bind(latest?.max_date ?? null, new Date().toISOString(), existing.contact_id)
      .run();
  }

  const updated = await c.env.DB.prepare(
    "SELECT * FROM interactions WHERE id = ?"
  )
    .bind(id)
    .first<RawInteractionRow>();
  return c.json({
    interaction: updated ? normalizeInteractionRow(updated) : null,
  });
});

app.delete("/api/interactions/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT id, contact_id FROM interactions WHERE id = ?"
  )
    .bind(id)
    .first<{ id: string; contact_id: string }>();

  if (!existing) {
    return c.json({ error: "Interacción no encontrada" }, 404);
  }

  await c.env.DB.prepare("DELETE FROM interactions WHERE id = ?")
    .bind(id)
    .run();

  const latest = await c.env.DB.prepare(
    "SELECT MAX(date) AS max_date FROM interactions WHERE contact_id = ?"
  )
    .bind(existing.contact_id)
    .first<{ max_date: string | null }>();

  await c.env.DB.prepare(
    "UPDATE contacts SET last_contact_at = ?, updated_at = ? WHERE id = ?"
  )
    .bind(latest?.max_date ?? null, new Date().toISOString(), existing.contact_id)
    .run();

  return c.json({ deleted: true, id });
});

// ---------- Relationships ----------

app.get("/api/relationships", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM relationships ORDER BY created_at DESC"
  ).all<Relationship>();
  return c.json({ relationships: results });
});

app.post("/api/relationships", async (c) => {
  const body = await c.req.json().catch(() => null);
  const contactAId = cleanString(body?.contact_a_id);
  const contactBId = cleanString(body?.contact_b_id);
  const relationType = cleanString(body?.relation_type);

  if (!contactAId || !contactBId || !relationType) {
    return c.json(
      { error: "contact_a_id, contact_b_id y relation_type son obligatorios" },
      400
    );
  }
  if (contactAId === contactBId) {
    return c.json(
      { error: "Una persona no puede relacionarse consigo misma" },
      400
    );
  }

  const [a, b] = await Promise.all([
    c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
      .bind(contactAId)
      .first(),
    c.env.DB.prepare("SELECT id FROM contacts WHERE id = ?")
      .bind(contactBId)
      .first(),
  ]);
  if (!a || !b) {
    return c.json({ error: "Alguno de los contactos no existe" }, 404);
  }

  const duplicate = await c.env.DB.prepare(
    `SELECT id FROM relationships
     WHERE (contact_a_id = ? AND contact_b_id = ?)
        OR (contact_a_id = ? AND contact_b_id = ?)`
  )
    .bind(contactAId, contactBId, contactBId, contactAId)
    .first<{ id: string }>();
  if (duplicate) {
    return c.json(
      { error: "Ya existe una relación registrada entre estas dos personas" },
      409
    );
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO relationships (id, contact_a_id, contact_b_id, relation_type, notes)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, contactAId, contactBId, relationType, cleanString(body?.notes))
    .run();

  const rel = await c.env.DB.prepare(
    "SELECT * FROM relationships WHERE id = ?"
  )
    .bind(id)
    .first<Relationship>();
  return c.json({ relationship: rel }, 201);
});

app.patch("/api/relationships/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT * FROM relationships WHERE id = ?"
  )
    .bind(id)
    .first<Relationship>();

  if (!existing) {
    return c.json({ error: "Relación no encontrada" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Cuerpo JSON inválido" }, 400);
  }

  const swapDirection = body.swap_direction === true;
  const nextA = swapDirection ? existing.contact_b_id : existing.contact_a_id;
  const nextB = swapDirection ? existing.contact_a_id : existing.contact_b_id;
  const relationType =
    body.relation_type !== undefined
      ? cleanString(body.relation_type)
      : existing.relation_type;

  if (!relationType) {
    return c.json({ error: "El tipo de relación no puede estar vacío" }, 400);
  }

  const notes =
    body.notes !== undefined ? cleanString(body.notes) : existing.notes;

  await c.env.DB.prepare(
    `UPDATE relationships
     SET contact_a_id = ?, contact_b_id = ?, relation_type = ?, notes = ?
     WHERE id = ?`
  )
    .bind(nextA, nextB, relationType, notes, id)
    .run();

  const updated = await c.env.DB.prepare(
    "SELECT * FROM relationships WHERE id = ?"
  )
    .bind(id)
    .first<Relationship>();

  return c.json({ relationship: updated });
});

app.delete("/api/relationships/:id", async (c) => {
  const id = c.req.param("id");
  const res = await c.env.DB.prepare("DELETE FROM relationships WHERE id = ?")
    .bind(id)
    .run();
  if (!res.meta.changes) {
    return c.json({ error: "Relación no encontrada" }, 404);
  }
  return c.json({ deleted: true, id });
});

// ---------- Tasks (Kanban & Task Monsters) ----------

registerTasksRoutes(app);

// ---------- Finance (Suscripciones y Deudas) ----------

registerSubscriptionsDebtsRoutes(app, { todayISO });

// ---------- Monthly Finance (Categories, Transactions, Savings Goals) ----------

registerFinanceRoutes(app);

// ---------- Habits ("El Jardín de Hábitos") ----------

registerHabitsRoutes(app);

// ---------- Graph (Mapa visual de relaciones) ----------

app.get("/api/graph", async (c) => {
  const [contactsRes, relsRes, ownerCtx] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM contacts ORDER BY name ASC").all<RawContactRow>(),
    c.env.DB.prepare(
      "SELECT id, contact_a_id, contact_b_id, relation_type, notes FROM relationships ORDER BY created_at ASC"
    ).all<{
      id: string;
      contact_a_id: string;
      contact_b_id: string;
      relation_type: string;
      notes: string | null;
    }>(),
    getOwnerContext(c.env.DB),
  ]);

  const counts = new Map<string, number>();
  const edges: GraphEdge[] = relsRes.results.map((r) => {
    counts.set(r.contact_a_id, (counts.get(r.contact_a_id) ?? 0) + 1);
    counts.set(r.contact_b_id, (counts.get(r.contact_b_id) ?? 0) + 1);
    return {
      id: r.id,
      source: r.contact_a_id,
      target: r.contact_b_id,
      relation_type: r.relation_type,
      notes: r.notes,
    };
  });

  const nodes: GraphNode[] = contactsRes.results.map((raw) => {
    const isMe = Boolean(raw.is_me);
    return {
      id: raw.id,
      name: raw.name,
      nickname: raw.nickname,
      avatar: raw.avatar,
      circle: raw.circle,
      city: raw.city,
      relation_count: counts.get(raw.id) ?? 0,
      is_me: isMe,
      me_relation: isMe ? null : (ownerCtx.relationsByContactId.get(raw.id) ?? null),
    };
  });

  const payload: GraphData = {
    nodes,
    edges,
    ...(ownerCtx.me ? { me_id: ownerCtx.me.id } : {}),
  };
  return c.json(payload);
});

// ---------- Export (JSON & Markdown v1.4) ----------

registerBackupRoutes(app, {
  getTagsForContacts,
  hydrateTaskRow,
  hydrateDebtRow,
  todayISO,
});

// ---------- Import (vCard / CSV & JSON Backup Restore) ----------

app.post("/api/import/contacts", async (c) => {
  const body = await c.req.json().catch(() => null);
  const res = await handleImportContacts(c.env.DB, body);
  if (res.status === 200 && "imported" in res.data) {
    await recordSecurityEvent(
      c.env.DB,
      "import_contacts",
      getClientIp(c),
      getClientCountry(c),
      `${res.data.imported} importados (${res.data.skipped} omitidos)`
    );
  }
  return c.json(res.data, res.status as 200 | 400);
});

app.post("/api/import/backup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const res = await handleImportBackup(c.env.DB, body);
  if (res.status === 200 && "imported" in res.data) {
    await recordSecurityEvent(
      c.env.DB,
      "import_backup",
      getClientIp(c),
      getClientCountry(c),
      `Modo ${res.data.mode}: ${res.data.imported.contacts} contactos`
    );
  }
  return c.json(res.data, res.status as 200 | 400);
});

// ---------- Natural-Language Capture ----------

app.post("/api/capture/parse", async (c) => {
  const body = await c.req.json().catch(() => null);
  const text = cleanString(body?.text);
  if (!text) {
    return c.json({ error: "Escribe una nota para analizar" }, 400);
  }
  if (text.length > 2000) {
    return c.json({ error: "La nota no puede superar los 2000 caracteres" }, 400);
  }

  const [{ results: rawContacts }, ownerCtx] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM contacts ORDER BY name ASC").all<RawContactRow>(),
    getOwnerContext(c.env.DB),
  ]);
  const contacts = rawContacts.map((r) => ({
    id: r.id,
    name: r.name,
    nickname: r.nickname,
    circle: r.circle,
    is_me: Boolean(r.is_me),
  }));

  const proposal = await parseCaptureWithAiFallback(
    text,
    contacts,
    c.env.AI,
    ownerCtx.captureContext
  );
  return c.json({ proposal });
});

app.post("/api/capture/apply", async (c) => {
  const body = await c.req.json().catch(() => null);
  const proposal = body?.proposal as CaptureProposal | undefined;
  if (!proposal || typeof proposal !== "object" || !proposal.contact) {
    return c.json({ error: "Propuesta de captura inválida" }, 400);
  }

  let contactId = cleanString(proposal.contact.id);
  let contactName = cleanString(proposal.contact.name) ?? "";
  let createdContact = false;

  if (proposal.contact.mode === "existing" && contactId) {
    const found = await c.env.DB.prepare(
      "SELECT id, name FROM contacts WHERE id = ?"
    )
      .bind(contactId)
      .first<{ id: string; name: string }>();
    if (!found) {
      return c.json({ error: "El contacto seleccionado no existe" }, 404);
    }
    contactName = found.name;
  } else {
    if (!contactName) {
      return c.json(
        { error: "Indica el nombre de la persona o selecciona un contacto existente" },
        400
      );
    }
    contactId = crypto.randomUUID();
    const now = new Date().toISOString();
    const circle: Circle = isValidCircle(proposal.contact.circle)
      ? proposal.contact.circle
      : "Amigos";
    await c.env.DB.prepare(
      `INSERT INTO contacts (id, name, circle, city, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(
        contactId,
        contactName,
        circle,
        cleanString(proposal.contact.city),
        now,
        now
      )
      .run();
    createdContact = true;
  }

  let createdInteractionId: string | null = null;
  if (
    proposal.interaction &&
    proposal.interaction.include !== false &&
    cleanString(proposal.interaction.summary)
  ) {
    const interId = crypto.randomUUID();
    const date = cleanString(proposal.interaction.date) ?? todayISO();
    const channel = cleanString(proposal.interaction.channel) ?? "En persona";
    const summary = cleanString(proposal.interaction.summary)!;
    const pending = cleanString(proposal.interaction.pending_topics);

    await c.env.DB.prepare(
      `INSERT INTO interactions (id, contact_id, date, channel, summary, pending_topics)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(interId, contactId, date, channel, summary, pending)
      .run();

    const currentContact = await c.env.DB.prepare(
      "SELECT last_contact_at FROM contacts WHERE id = ?"
    )
      .bind(contactId)
      .first<{ last_contact_at: string | null }>();
    if (!currentContact?.last_contact_at || date > currentContact.last_contact_at) {
      await c.env.DB.prepare(
        "UPDATE contacts SET last_contact_at = ?, updated_at = ? WHERE id = ?"
      )
        .bind(date, new Date().toISOString(), contactId)
        .run();
    }
    createdInteractionId = interId;
  }

  let createdPreferencesCount = 0;
  if (Array.isArray(proposal.preferences)) {
    for (const pref of proposal.preferences) {
      const category = cleanString(pref?.category);
      const value = cleanString(pref?.value);
      if (!category || !value) continue;
      await c.env.DB.prepare(
        "INSERT INTO preferences (id, contact_id, category, value, notes) VALUES (?, ?, ?, ?, ?)"
      )
        .bind(
          crypto.randomUUID(),
          contactId,
          category,
          value,
          cleanString(pref?.notes)
        )
        .run();
      createdPreferencesCount += 1;
    }
  }

  let createdGiftsCount = 0;
  if (Array.isArray(proposal.gifts)) {
    for (const gift of proposal.gifts) {
      const item = cleanString(gift?.item);
      if (!item) continue;
      const direction = gift?.direction === "received" ? "received" : "given";
      const status =
        gift?.status === "idea" || gift?.status === "planned"
          ? gift.status
          : "completed";
      await c.env.DB.prepare(
        `INSERT INTO gifts (id, contact_id, direction, item, occasion, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          crypto.randomUUID(),
          contactId,
          direction,
          item,
          cleanString(gift?.occasion),
          status
        )
        .run();
      createdGiftsCount += 1;
    }
  }

  const result: CaptureApplyResult = {
    contact_id: contactId,
    contact_name: contactName,
    created_contact: createdContact,
    created_interaction_id: createdInteractionId,
    created_preferences_count: createdPreferencesCount,
    created_gifts_count: createdGiftsCount,
  };
  return c.json({ result }, 201);
});

// ---------- MCP Server (Streamable HTTP / JSON-RPC 2.0) ----------

app.use(
  "/mcp",
  cors({
    origin: (origin, c) =>
      origin && isAllowedOrigin(origin, c.req.url) ? origin : "",
    credentials: true,
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

app.get("/mcp", async (c) => {
  const scope = await getMcpAccessScope(c, c.env);
  if (!scope) {
    return c.json({ error: "Token Bearer requerido para MCP" }, 401);
  }
  return c.json({
    name: "crm-personal-mcp",
    protocol: "MCP JSON-RPC 2.0 over HTTP",
    endpoint: "/mcp",
    access_scope: scope,
    tools_count: MCP_TOOLS.length,
    tools: MCP_TOOLS.map((t) => t.name),
  });
});

app.post("/mcp", async (c) => {
  if (isCrossSiteBrowserMutation(c)) {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Forbidden: origen cruzado no permitido" },
      },
      403
    );
  }

  const scope = await getMcpAccessScope(c, c.env);
  if (!scope) {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Unauthorized: Bearer API_TOKEN requerido" },
      },
      401
    );
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: JSON inválido" },
      },
      400
    );
  }

  const response = await handleMcpJsonRpc(
    app as unknown as Hono<{ Bindings: Record<string, unknown> }>,
    c.env as unknown as Record<string, unknown>,
    body,
    {
      authorization: c.req.header("Authorization"),
      cookie: c.req.header("Cookie"),
      scope,
    }
  );

  if (response.body === null) {
    return c.body(null, response.status as 202);
  }
  return c.json(response.body, response.status as 200 | 400);
});

export default app;
