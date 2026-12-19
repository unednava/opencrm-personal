import {
  CIRCLES,
  DEBT_DIRECTIONS,
  DEBT_STATUSES,
  FINANCE_TRANSACTION_TYPES,
  HABIT_AREAS,
  HABIT_COLORS,
  HABIT_KINDS,
  SAVINGS_GOAL_STATUSES,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Circle,
  type DebtDirection,
  type DebtStatus,
  type FinanceTransactionType,
  type GiftDirection,
  type GiftStatus,
  type HabitArea,
  type HabitColor,
  type HabitKind,
  type SavingsGoalStatus,
  type SubscriptionCycle,
  type SubscriptionStatus,
  type TaskArea,
  type TaskPriority,
  type TaskStatus,
} from "../shared/types";

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizePhoneDigits(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/\D/g, "");
}

function isValidCircle(value: unknown): value is Circle {
  return typeof value === "string" && (CIRCLES as string[]).includes(value);
}

const GIFT_STAGES = new Set([
  "wishlist",
  "cart",
  "purchased",
  "wrapped",
  "delivered",
]);

export interface ContactImportItem {
  name: string;
  nickname?: string | null;
  circle?: Circle;
  birthday?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  how_we_met?: string | null;
  notes?: string | null;
}

export interface ImportContactsResult {
  imported: number;
  skipped: number;
  total: number;
}

export async function handleImportContacts(
  db: D1Database,
  body: unknown
): Promise<{ status: number; data: ImportContactsResult | { error: string } }> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, data: { error: "Cuerpo JSON inválido" } };
  }
  const raw = body as {
    contacts?: unknown;
    skip_duplicates?: unknown;
    default_circle?: unknown;
  };
  if (!Array.isArray(raw.contacts) || raw.contacts.length === 0) {
    return {
      status: 400,
      data: { error: "Envía al menos un contacto para importar" },
    };
  }
  if (raw.contacts.length > 500) {
    return {
      status: 400,
      data: { error: "Máximo 500 contactos por importación" },
    };
  }

  const skipDuplicates = raw.skip_duplicates !== false;
  const defaultCircle: Circle = isValidCircle(raw.default_circle)
    ? raw.default_circle
    : "Amigos";

  const existingNames = new Set<string>();
  const existingEmails = new Set<string>();
  const existingPhones = new Set<string>();

  if (skipDuplicates) {
    const { results } = await db
      .prepare("SELECT name, email, phone FROM contacts")
      .all<{ name: string; email: string | null; phone: string | null }>();
    for (const row of results) {
      existingNames.add(normalizeName(row.name));
      if (row.email) existingEmails.add(row.email.trim().toLowerCase());
      const digits = normalizePhoneDigits(row.phone);
      if (digits.length >= 7) existingPhones.add(digits);
    }
  }

  let skipped = 0;
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];

  for (const entry of raw.contacts) {
    if (!entry || typeof entry !== "object") {
      skipped += 1;
      continue;
    }
    const item = entry as Record<string, unknown>;
    const name = cleanString(item.name);
    if (!name) {
      skipped += 1;
      continue;
    }

    const email = cleanString(item.email);
    const phone = cleanString(item.phone);
    const normName = normalizeName(name);
    const normEmail = email ? email.toLowerCase() : "";
    const normPhone = normalizePhoneDigits(phone);

    if (skipDuplicates) {
      const isDup =
        existingNames.has(normName) ||
        (normEmail !== "" && existingEmails.has(normEmail)) ||
        (normPhone.length >= 7 && existingPhones.has(normPhone));
      if (isDup) {
        skipped += 1;
        continue;
      }
      existingNames.add(normName);
      if (normEmail) existingEmails.add(normEmail);
      if (normPhone.length >= 7) existingPhones.add(normPhone);
    }

    const circle: Circle = isValidCircle(item.circle)
      ? item.circle
      : defaultCircle;
    const id = crypto.randomUUID();

    statements.push(
      db
        .prepare(
          `INSERT INTO contacts (
            id, name, nickname, avatar, circle, birthday, phone, email, city,
            how_we_met, ideal_contact_frequency_days, last_contact_at, notes,
            created_at, updated_at
          ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`
        )
        .bind(
          id,
          name,
          cleanString(item.nickname),
          circle,
          cleanString(item.birthday),
          phone,
          email,
          cleanString(item.city),
          cleanString(item.how_we_met),
          cleanString(item.notes),
          now,
          now
        )
    );
  }

  const CHUNK_SIZE = 50;
  for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
    await db.batch(statements.slice(i, i + CHUNK_SIZE));
  }

  return {
    status: 200,
    data: {
      imported: statements.length,
      skipped,
      total: raw.contacts.length,
    },
  };
}

export interface ImportBackupResult {
  mode: "merge" | "replace";
  imported: {
    contacts: number;
    tags: number;
    preferences: number;
    gifts: number;
    interactions: number;
    relationships: number;
    tasks: number;
    subscriptions: number;
    debts: number;
    finance_categories: number;
    finance_transactions: number;
    savings_goals: number;
    savings_goal_entries: number;
    task_monsters: number;
    habits: number;
    habit_logs: number;
  };
}

export async function handleImportBackup(
  db: D1Database,
  body: unknown
): Promise<{ status: number; data: ImportBackupResult | { error: string } }> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, data: { error: "Cuerpo JSON inválido" } };
  }
  const raw = body as { mode?: unknown; bundle?: unknown };
  const mode: "merge" | "replace" = raw.mode === "replace" ? "replace" : "merge";
  const bundle =
    raw.bundle && typeof raw.bundle === "object" && !Array.isArray(raw.bundle)
      ? (raw.bundle as Record<string, unknown>)
      : (raw as Record<string, unknown>);

  if (!Array.isArray(bundle.contacts)) {
    return {
      status: 400,
      data: {
        error:
          "El archivo JSON no tiene el formato de respaldo de CRM Personal (falta el arreglo contacts).",
      },
    };
  }

  if (mode === "replace") {
    for (const optionalTable of [
      "habit_logs",
      "habits",
      "task_monsters",
      "savings_goal_entries",
      "savings_goals",
      "finance_transactions",
      "finance_categories",
    ]) {
      try {
        await db.prepare(`DELETE FROM ${optionalTable}`).run();
      } catch {
        // Tabla opcional en esquemas anteriores
      }
    }

    for (const table of [
      "debts",
      "subscriptions",
      "tasks",
      "relationships",
      "interactions",
      "gifts",
      "preferences",
      "contact_tags",
      "tags",
      "contacts",
    ]) {
      await db.prepare(`DELETE FROM ${table}`).run();
    }
  }

  const counts: ImportBackupResult["imported"] = {
    contacts: 0,
    tags: 0,
    preferences: 0,
    gifts: 0,
    interactions: 0,
    relationships: 0,
    tasks: 0,
    subscriptions: 0,
    debts: 0,
    finance_categories: 0,
    finance_transactions: 0,
    savings_goals: 0,
    savings_goal_entries: 0,
    task_monsters: 0,
    habits: 0,
    habit_logs: 0,
  };
  const now = new Date().toISOString();

  // Comprobar si ya existe un perfil dueño ("Mi perfil") para no violar el índice único en merge
  let hasOwnerContact = false;
  try {
    const existingMe = await db
      .prepare("SELECT id FROM contacts WHERE is_me = 1 LIMIT 1")
      .first<{ id: string }>();
    hasOwnerContact = Boolean(existingMe);
  } catch {
    hasOwnerContact = false;
  }

  // 1. Tags globales
  const tagIdByName = new Map<string, string>();
  const existingTags = await db
    .prepare("SELECT id, name FROM tags")
    .all<{ id: string; name: string }>();
  for (const t of existingTags.results) {
    tagIdByName.set(t.name.toLowerCase(), t.id);
  }

  if (Array.isArray(bundle.tags)) {
    for (const rawTag of bundle.tags) {
      if (!rawTag || typeof rawTag !== "object") continue;
      const t = rawTag as Record<string, unknown>;
      const name = cleanString(t.name);
      if (!name) continue;
      if (tagIdByName.has(name.toLowerCase())) continue;
      const id = cleanString(t.id) ?? crypto.randomUUID();
      const color = cleanString(t.color) ?? "#6366f1";
      const res = await db
        .prepare("INSERT OR IGNORE INTO tags (id, name, color) VALUES (?, ?, ?)")
        .bind(id, name, color)
        .run();
      if (res.meta.changes) {
        counts.tags += 1;
        tagIdByName.set(name.toLowerCase(), id);
      }
    }
  }

  // 2. Contactos + subentidades
  for (const rawContact of bundle.contacts) {
    if (!rawContact || typeof rawContact !== "object") continue;
    const ct = rawContact as Record<string, unknown>;
    const name = cleanString(ct.name);
    if (!name) continue;
    const contactId = cleanString(ct.id) ?? crypto.randomUUID();
    const circle: Circle = isValidCircle(ct.circle) ? ct.circle : "Amigos";
    const freq =
      typeof ct.ideal_contact_frequency_days === "number" &&
      ct.ideal_contact_frequency_days > 0
        ? Math.floor(ct.ideal_contact_frequency_days)
        : null;
    const wantsMe = Boolean(ct.is_me) && !hasOwnerContact;

    const cRes = await db
      .prepare(
        `INSERT OR IGNORE INTO contacts (
          id, name, nickname, avatar, circle, birthday, phone, email, city,
          how_we_met, ideal_contact_frequency_days, last_contact_at, notes,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        contactId,
        name,
        cleanString(ct.nickname),
        cleanString(ct.avatar),
        circle,
        cleanString(ct.birthday),
        cleanString(ct.phone),
        cleanString(ct.email),
        cleanString(ct.city),
        cleanString(ct.how_we_met),
        freq,
        cleanString(ct.last_contact_at),
        cleanString(ct.notes),
        cleanString(ct.created_at) ?? now,
        cleanString(ct.updated_at) ?? now
      )
      .run();
    if (cRes.meta.changes) {
      counts.contacts += 1;
      if (wantsMe) {
        try {
          await db
            .prepare("UPDATE contacts SET is_me = 1 WHERE id = ?")
            .bind(contactId)
            .run();
          hasOwnerContact = true;
        } catch {
          // Ignorar si esquema legado no tiene is_me
        }
      }
    }

    if (Array.isArray(ct.tags)) {
      for (const rawTag of ct.tags) {
        if (!rawTag || typeof rawTag !== "object") continue;
        const t = rawTag as Record<string, unknown>;
        const tagName = cleanString(t.name);
        if (!tagName) continue;
        let tagId = tagIdByName.get(tagName.toLowerCase());
        if (!tagId) {
          tagId = cleanString(t.id) ?? crypto.randomUUID();
          const tRes = await db
            .prepare(
              "INSERT OR IGNORE INTO tags (id, name, color) VALUES (?, ?, ?)"
            )
            .bind(tagId, tagName, cleanString(t.color) ?? "#6366f1")
            .run();
          if (tRes.meta.changes) counts.tags += 1;
          tagIdByName.set(tagName.toLowerCase(), tagId);
        }
        await db
          .prepare(
            "INSERT OR IGNORE INTO contact_tags (contact_id, tag_id) VALUES (?, ?)"
          )
          .bind(contactId, tagId)
          .run();
      }
    }

    if (Array.isArray(ct.preferences)) {
      for (const rawPref of ct.preferences) {
        if (!rawPref || typeof rawPref !== "object") continue;
        const p = rawPref as Record<string, unknown>;
        const category = cleanString(p.category);
        const value = cleanString(p.value);
        if (!category || !value) continue;
        const pRes = await db
          .prepare(
            `INSERT OR IGNORE INTO preferences (id, contact_id, category, value, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(p.id) ?? crypto.randomUUID(),
            contactId,
            category,
            value,
            cleanString(p.notes),
            cleanString(p.created_at) ?? now
          )
          .run();
        if (pRes.meta.changes) counts.preferences += 1;
      }
    }

    if (Array.isArray(ct.gifts)) {
      for (const rawGift of ct.gifts) {
        if (!rawGift || typeof rawGift !== "object") continue;
        const g = rawGift as Record<string, unknown>;
        const item = cleanString(g.item);
        if (!item) continue;
        const direction: GiftDirection =
          g.direction === "received" ? "received" : "given";
        const status: GiftStatus =
          g.status === "idea" || g.status === "planned"
            ? g.status
            : "completed";
        const price =
          typeof g.price === "number" && Number.isFinite(g.price)
            ? g.price
            : null;
        const giftId = cleanString(g.id) ?? crypto.randomUUID();
        const rawStage = cleanString(g.stage);
        const stage = rawStage && GIFT_STAGES.has(rawStage) ? rawStage : null;
        const rating =
          typeof g.reaction_rating === "number" &&
          g.reaction_rating >= 1 &&
          g.reaction_rating <= 5
            ? Math.round(g.reaction_rating)
            : null;

        let gChanges = 0;
        try {
          const gRes = await db
            .prepare(
              `INSERT OR IGNORE INTO gifts (
                id, contact_id, direction, item, occasion, date, status, stage,
                price, notes, store_name, store_url, reaction_rating, reaction_note, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              giftId,
              contactId,
              direction,
              item,
              cleanString(g.occasion),
              cleanString(g.date),
              status,
              stage,
              price,
              cleanString(g.notes),
              cleanString(g.store_name),
              cleanString(g.store_url),
              rating,
              cleanString(g.reaction_note),
              cleanString(g.created_at) ?? now
            )
            .run();
          gChanges = gRes.meta.changes;
        } catch {
          const gRes = await db
            .prepare(
              `INSERT OR IGNORE INTO gifts (
                id, contact_id, direction, item, occasion, date, status, price, notes, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              giftId,
              contactId,
              direction,
              item,
              cleanString(g.occasion),
              cleanString(g.date),
              status,
              price,
              cleanString(g.notes),
              cleanString(g.created_at) ?? now
            )
            .run();
          gChanges = gRes.meta.changes;
        }
        if (gChanges) counts.gifts += 1;
      }
    }

    if (Array.isArray(ct.interactions)) {
      for (const rawInter of ct.interactions) {
        if (!rawInter || typeof rawInter !== "object") continue;
        const i = rawInter as Record<string, unknown>;
        const summary = cleanString(i.summary);
        const date = cleanString(i.date);
        if (!summary || !date) continue;
        const interId = cleanString(i.id) ?? crypto.randomUUID();
        const speaker = i.speaker === "contact" ? "contact" : "me";
        const pendingDone = i.pending_done ? 1 : 0;

        let iChanges = 0;
        try {
          const iRes = await db
            .prepare(
              `INSERT OR IGNORE INTO interactions (
                id, contact_id, date, channel, summary, pending_topics, speaker, pending_done, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              interId,
              contactId,
              date,
              cleanString(i.channel) ?? "En persona",
              summary,
              cleanString(i.pending_topics),
              speaker,
              pendingDone,
              cleanString(i.created_at) ?? now
            )
            .run();
          iChanges = iRes.meta.changes;
        } catch {
          const iRes = await db
            .prepare(
              `INSERT OR IGNORE INTO interactions (
                id, contact_id, date, channel, summary, pending_topics, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              interId,
              contactId,
              date,
              cleanString(i.channel) ?? "En persona",
              summary,
              cleanString(i.pending_topics),
              cleanString(i.created_at) ?? now
            )
            .run();
          iChanges = iRes.meta.changes;
        }
        if (iChanges) counts.interactions += 1;
      }
    }
  }

  // 3. Relaciones
  if (Array.isArray(bundle.relationships)) {
    for (const rawRel of bundle.relationships) {
      if (!rawRel || typeof rawRel !== "object") continue;
      const r = rawRel as Record<string, unknown>;
      const a = cleanString(r.contact_a_id);
      const b = cleanString(r.contact_b_id);
      const relationType = cleanString(r.relation_type);
      if (!a || !b || a === b || !relationType) continue;
      try {
        const rRes = await db
          .prepare(
            `INSERT OR IGNORE INTO relationships (id, contact_a_id, contact_b_id, relation_type, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(r.id) ?? crypto.randomUUID(),
            a,
            b,
            relationType,
            cleanString(r.notes),
            cleanString(r.created_at) ?? now
          )
          .run();
        if (rRes.meta.changes) counts.relationships += 1;
      } catch {
        // Ignorar si alguno de los contactos no existe
      }
    }
  }

  // 4. Tareas Kanban + Subtareas
  if (Array.isArray(bundle.tasks)) {
    for (const rawTask of bundle.tasks) {
      if (!rawTask || typeof rawTask !== "object") continue;
      const t = rawTask as Record<string, unknown>;
      const title = cleanString(t.title);
      if (!title) continue;
      const status: TaskStatus = TASK_STATUSES.includes(t.status as TaskStatus)
        ? (t.status as TaskStatus)
        : "todo";
      const area: TaskArea = TASK_AREAS.includes(t.area as TaskArea)
        ? (t.area as TaskArea)
        : "Personal";
      const priority: TaskPriority = TASK_PRIORITIES.includes(
        t.priority as TaskPriority
      )
        ? (t.priority as TaskPriority)
        : "media";
      const position =
        typeof t.position === "number" && Number.isFinite(t.position)
          ? Math.floor(t.position)
          : 0;
      const subtasksJson = Array.isArray(t.subtasks)
        ? JSON.stringify(
            t.subtasks
              .filter(
                (item): item is Record<string, unknown> =>
                  Boolean(item) && typeof item === "object"
              )
              .slice(0, 30)
              .map((item) => ({
                id: cleanString(item.id) ?? crypto.randomUUID(),
                title: (cleanString(item.title) ?? "Subtarea").slice(0, 160),
                done: Boolean(item.done),
              }))
          )
        : cleanString(t.subtasks_json);

      try {
        let tChanges = 0;
        try {
          const tRes = await db
            .prepare(
              `INSERT OR IGNORE INTO tasks (
                id, title, description, status, area, priority, due_date, contact_id, position, subtasks_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              cleanString(t.id) ?? crypto.randomUUID(),
              title,
              cleanString(t.description),
              status,
              area,
              priority,
              cleanString(t.due_date),
              cleanString(t.contact_id),
              position,
              subtasksJson,
              cleanString(t.created_at) ?? now,
              cleanString(t.updated_at) ?? now
            )
            .run();
          tChanges = tRes.meta.changes;
        } catch {
          const tRes = await db
            .prepare(
              `INSERT OR IGNORE INTO tasks (
                id, title, description, status, area, priority, due_date, contact_id, position, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              cleanString(t.id) ?? crypto.randomUUID(),
              title,
              cleanString(t.description),
              status,
              area,
              priority,
              cleanString(t.due_date),
              cleanString(t.contact_id),
              position,
              cleanString(t.created_at) ?? now,
              cleanString(t.updated_at) ?? now
            )
            .run();
          tChanges = tRes.meta.changes;
        }
        if (tChanges) counts.tasks += 1;
      } catch {
        // Ignorar FK inválida
      }
    }
  }

  // 5. Suscripciones
  if (Array.isArray(bundle.subscriptions)) {
    for (const rawSub of bundle.subscriptions) {
      if (!rawSub || typeof rawSub !== "object") continue;
      const s = rawSub as Record<string, unknown>;
      const name = cleanString(s.name);
      const amount =
        typeof s.amount === "number" && Number.isFinite(s.amount) && s.amount >= 0
          ? s.amount
          : null;
      if (!name || amount === null) continue;
      const cycle: SubscriptionCycle = SUBSCRIPTION_CYCLES.includes(
        s.billing_cycle as SubscriptionCycle
      )
        ? (s.billing_cycle as SubscriptionCycle)
        : "monthly";
      const status: SubscriptionStatus = SUBSCRIPTION_STATUSES.includes(
        s.status as SubscriptionStatus
      )
        ? (s.status as SubscriptionStatus)
        : "active";
      const sRes = await db
        .prepare(
          `INSERT OR IGNORE INTO subscriptions (
            id, name, amount, currency, billing_cycle, next_billing_date,
            category, status, payment_method, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          cleanString(s.id) ?? crypto.randomUUID(),
          name,
          amount,
          cleanString(s.currency)?.toUpperCase() ?? "USD",
          cycle,
          cleanString(s.next_billing_date),
          cleanString(s.category) ?? "Otros",
          status,
          cleanString(s.payment_method),
          cleanString(s.notes),
          cleanString(s.created_at) ?? now,
          cleanString(s.updated_at) ?? now
        )
        .run();
      if (sRes.meta.changes) counts.subscriptions += 1;
    }
  }

  // 6. Deudas (incluyendo paid_amount de Billetera de Deudas)
  if (Array.isArray(bundle.debts)) {
    for (const rawDebt of bundle.debts) {
      if (!rawDebt || typeof rawDebt !== "object") continue;
      const d = rawDebt as Record<string, unknown>;
      const contactId = cleanString(d.contact_id);
      const concept = cleanString(d.concept);
      const amount =
        typeof d.amount === "number" && Number.isFinite(d.amount) && d.amount > 0
          ? d.amount
          : null;
      const direction: DebtDirection | null = DEBT_DIRECTIONS.includes(
        d.direction as DebtDirection
      )
        ? (d.direction as DebtDirection)
        : null;
      if (!contactId || !concept || amount === null || !direction) continue;
      const status: DebtStatus = DEBT_STATUSES.includes(d.status as DebtStatus)
        ? (d.status as DebtStatus)
        : "open";
      const rawPaid =
        typeof d.paid_amount === "number" && Number.isFinite(d.paid_amount)
          ? Math.max(0, Math.min(amount, d.paid_amount))
          : status === "settled"
            ? amount
            : 0;

      try {
        let dChanges = 0;
        try {
          const dRes = await db
            .prepare(
              `INSERT OR IGNORE INTO debts (
                id, contact_id, direction, amount, paid_amount, currency, concept,
                date, due_date, status, settled_at, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              cleanString(d.id) ?? crypto.randomUUID(),
              contactId,
              direction,
              amount,
              rawPaid,
              cleanString(d.currency)?.toUpperCase() ?? "USD",
              concept,
              cleanString(d.date) ?? now.slice(0, 10),
              cleanString(d.due_date),
              status,
              status === "settled" ? cleanString(d.settled_at) : null,
              cleanString(d.notes),
              cleanString(d.created_at) ?? now,
              cleanString(d.updated_at) ?? now
            )
            .run();
          dChanges = dRes.meta.changes;
        } catch {
          const dRes = await db
            .prepare(
              `INSERT OR IGNORE INTO debts (
                id, contact_id, direction, amount, currency, concept,
                date, due_date, status, settled_at, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              cleanString(d.id) ?? crypto.randomUUID(),
              contactId,
              direction,
              amount,
              cleanString(d.currency)?.toUpperCase() ?? "USD",
              concept,
              cleanString(d.date) ?? now.slice(0, 10),
              cleanString(d.due_date),
              status,
              status === "settled" ? cleanString(d.settled_at) : null,
              cleanString(d.notes),
              cleanString(d.created_at) ?? now,
              cleanString(d.updated_at) ?? now
            )
            .run();
          dChanges = dRes.meta.changes;
        }
        if (dChanges) counts.debts += 1;
      } catch {
        // Ignorar si el contacto no existe
      }
    }
  }

  // 7. Finanzas mensuales y Bóvedas de ahorro (0005)
  if (Array.isArray(bundle.finance_categories)) {
    for (const rawCat of bundle.finance_categories) {
      if (!rawCat || typeof rawCat !== "object") continue;
      const fc = rawCat as Record<string, unknown>;
      const name = cleanString(fc.name);
      if (!name) continue;
      const type: FinanceTransactionType = FINANCE_TRANSACTION_TYPES.includes(
        fc.type as FinanceTransactionType
      )
        ? (fc.type as FinanceTransactionType)
        : "expense";
      const sortOrder =
        typeof fc.sort_order === "number" && Number.isFinite(fc.sort_order)
          ? Math.floor(fc.sort_order)
          : 0;
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO finance_categories (id, name, type, icon, color, sort_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(fc.id) ?? crypto.randomUUID(),
            name,
            type,
            cleanString(fc.icon) ?? "wallet",
            cleanString(fc.color) ?? "indigo",
            sortOrder,
            cleanString(fc.created_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.finance_categories += 1;
      } catch {
        // Esquema sin 0005
      }
    }
  }

  if (Array.isArray(bundle.finance_transactions)) {
    for (const rawTx of bundle.finance_transactions) {
      if (!rawTx || typeof rawTx !== "object") continue;
      const tx = rawTx as Record<string, unknown>;
      const amount =
        typeof tx.amount === "number" && Number.isFinite(tx.amount) && tx.amount > 0
          ? tx.amount
          : null;
      const date = cleanString(tx.date);
      if (amount === null || !date) continue;
      const type: FinanceTransactionType = FINANCE_TRANSACTION_TYPES.includes(
        tx.type as FinanceTransactionType
      )
        ? (tx.type as FinanceTransactionType)
        : "expense";
      const monthKey = cleanString(tx.month_key) ?? date.slice(0, 7);
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO finance_transactions (
              id, type, amount, currency, category_id, category_name, category_icon,
              date, month_key, note, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(tx.id) ?? crypto.randomUUID(),
            type,
            amount,
            cleanString(tx.currency)?.toUpperCase() ?? "USD",
            cleanString(tx.category_id),
            cleanString(tx.category_name) ?? "General",
            cleanString(tx.category_icon) ?? "wallet",
            date,
            monthKey,
            cleanString(tx.note),
            cleanString(tx.created_at) ?? now,
            cleanString(tx.updated_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.finance_transactions += 1;
      } catch {
        // Esquema sin 0005 o FK categoría
      }
    }
  }

  if (Array.isArray(bundle.savings_goals)) {
    for (const rawGoal of bundle.savings_goals) {
      if (!rawGoal || typeof rawGoal !== "object") continue;
      const sg = rawGoal as Record<string, unknown>;
      const name = cleanString(sg.name);
      const targetAmount =
        typeof sg.target_amount === "number" &&
        Number.isFinite(sg.target_amount) &&
        sg.target_amount > 0
          ? sg.target_amount
          : null;
      if (!name || targetAmount === null) continue;
      const currentAmount =
        typeof sg.current_amount === "number" && Number.isFinite(sg.current_amount)
          ? Math.max(0, sg.current_amount)
          : 0;
      const status: SavingsGoalStatus = SAVINGS_GOAL_STATUSES.includes(
        sg.status as SavingsGoalStatus
      )
        ? (sg.status as SavingsGoalStatus)
        : "active";
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO savings_goals (
              id, name, target_amount, current_amount, currency, icon, color,
              deadline, status, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(sg.id) ?? crypto.randomUUID(),
            name,
            targetAmount,
            currentAmount,
            cleanString(sg.currency)?.toUpperCase() ?? "USD",
            cleanString(sg.icon) ?? "piggy-bank",
            cleanString(sg.color) ?? "emerald",
            cleanString(sg.deadline),
            status,
            cleanString(sg.notes),
            cleanString(sg.created_at) ?? now,
            cleanString(sg.updated_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.savings_goals += 1;
      } catch {
        // Esquema sin 0005
      }
    }
  }

  if (Array.isArray(bundle.savings_goal_entries)) {
    for (const rawEntry of bundle.savings_goal_entries) {
      if (!rawEntry || typeof rawEntry !== "object") continue;
      const se = rawEntry as Record<string, unknown>;
      const goalId = cleanString(se.goal_id);
      const amount =
        typeof se.amount === "number" && Number.isFinite(se.amount)
          ? se.amount
          : null;
      const date = cleanString(se.date);
      if (!goalId || amount === null || !date) continue;
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO savings_goal_entries (id, goal_id, amount, date, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(se.id) ?? crypto.randomUUID(),
            goalId,
            amount,
            date,
            cleanString(se.note),
            cleanString(se.created_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.savings_goal_entries += 1;
      } catch {
        // Esquema sin 0005 o meta inexistente
      }
    }
  }

  // 8. Monstruos personalizados por área de tareas (0008)
  if (Array.isArray(bundle.task_monsters)) {
    for (const rawMonster of bundle.task_monsters) {
      if (!rawMonster || typeof rawMonster !== "object") continue;
      const tm = rawMonster as Record<string, unknown>;
      const area = TASK_AREAS.includes(tm.area as TaskArea)
        ? (tm.area as TaskArea)
        : null;
      const name = cleanString(tm.name);
      const recipe = cleanString(tm.avatar_recipe);
      if (!area || !name || !recipe) continue;
      try {
        const sql =
          mode === "replace"
            ? `INSERT OR REPLACE INTO task_monsters (area, name, avatar_recipe, updated_at) VALUES (?, ?, ?, ?)`
            : `INSERT OR IGNORE INTO task_monsters (area, name, avatar_recipe, updated_at) VALUES (?, ?, ?, ?)`;
        const res = await db
          .prepare(sql)
          .bind(area, name, recipe, cleanString(tm.updated_at) ?? now)
          .run();
        if (res.meta.changes) counts.task_monsters += 1;
      } catch {
        // Esquema sin 0008
      }
    }
  }

  // 9. Jardín de Hábitos y registros diarios (0011)
  if (Array.isArray(bundle.habits)) {
    for (const rawHabit of bundle.habits) {
      if (!rawHabit || typeof rawHabit !== "object") continue;
      const h = rawHabit as Record<string, unknown>;
      const name = cleanString(h.name);
      if (!name) continue;
      const area: HabitArea = HABIT_AREAS.includes(h.area as HabitArea)
        ? (h.area as HabitArea)
        : "Mañana";
      const kind: HabitKind = HABIT_KINDS.includes(h.kind as HabitKind)
        ? (h.kind as HabitKind)
        : "boolean";
      const color: HabitColor = HABIT_COLORS.includes(h.color as HabitColor)
        ? (h.color as HabitColor)
        : "emerald";
      const targetValue =
        typeof h.target_value === "number" &&
        Number.isFinite(h.target_value) &&
        h.target_value >= 1
          ? Math.floor(h.target_value)
          : 1;
      const sortOrder =
        typeof h.sort_order === "number" && Number.isFinite(h.sort_order)
          ? Math.floor(h.sort_order)
          : 0;
      const archived = h.archived ? 1 : 0;
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO habits (
              id, name, area, kind, target_value, unit_label, color,
              sort_order, archived, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(h.id) ?? crypto.randomUUID(),
            name,
            area,
            kind,
            targetValue,
            cleanString(h.unit_label),
            color,
            sortOrder,
            archived,
            cleanString(h.created_at) ?? now,
            cleanString(h.updated_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.habits += 1;
      } catch {
        // Esquema sin 0011
      }
    }
  }

  if (Array.isArray(bundle.habit_logs)) {
    for (const rawLog of bundle.habit_logs) {
      if (!rawLog || typeof rawLog !== "object") continue;
      const l = rawLog as Record<string, unknown>;
      const habitId = cleanString(l.habit_id);
      const date = cleanString(l.date);
      if (!habitId || !date) continue;
      const value =
        typeof l.value === "number" && Number.isFinite(l.value) && l.value >= 0
          ? Math.floor(l.value)
          : 0;
      const completed = l.completed ? 1 : 0;
      try {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO habit_logs (id, habit_id, date, value, completed, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(
            cleanString(l.id) ?? crypto.randomUUID(),
            habitId,
            date,
            value,
            completed,
            cleanString(l.updated_at) ?? now
          )
          .run();
        if (res.meta.changes) counts.habit_logs += 1;
      } catch {
        // Esquema sin 0011 o hábito ausente
      }
    }
  }

  return { status: 200, data: { mode, imported: counts } };
}
