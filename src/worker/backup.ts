import type { Hono } from "hono";
import {
  CIRCLES,
  TASK_AREAS,
  type Circle,
  type Contact,
  type ContactDetail,
  type Debt,
  type ExportBundle,
  type FinanceCategory,
  type FinanceTransaction,
  type Gift,
  type Habit,
  type HabitLog,
  type Interaction,
  type Preference,
  type Relationship,
  type SavingsGoal,
  type SavingsGoalEntry,
  type Subscription,
  type Tag,
  type Task,
  type TaskMonster,
  type TaskStatus,
} from "../shared/types";
import { getClientCountry, getClientIp, recordSecurityEvent } from "./auth";

type RawContactRow = Omit<Contact, "is_me"> & {
  is_me?: number | boolean | null;
};

type RawInteractionRow = Omit<Interaction, "pending_done"> & {
  pending_done?: number | boolean | null;
};

type RawHabitRow = Omit<Habit, "archived"> & {
  archived?: number | boolean | null;
};

type RawHabitLogRow = Omit<HabitLog, "completed"> & {
  completed?: number | boolean | null;
};

export interface BackupHelpers<TRawTask, TRawDebt> {
  getTagsForContacts: (
    db: D1Database,
    contactIds: string[]
  ) => Promise<Map<string, Tag[]>>;
  hydrateTaskRow: (row: TRawTask) => Task;
  hydrateDebtRow: (row: TRawDebt) => Debt;
  todayISO: () => string;
}

export async function buildExportBundle<TRawTask, TRawDebt>(
  db: D1Database,
  helpers: BackupHelpers<TRawTask, TRawDebt>
): Promise<ExportBundle> {
  const [
    contactsRes,
    tagsRes,
    prefsRes,
    giftsRes,
    interRes,
    relsRes,
    tasksRes,
    subsRes,
    debtsRes,
  ] = await Promise.all([
    db
      .prepare("SELECT * FROM contacts ORDER BY circle ASC, name ASC")
      .all<RawContactRow>(),
    db
      .prepare(
        `SELECT t.id, t.name, t.color, COUNT(ct.contact_id) AS count
         FROM tags t
         LEFT JOIN contact_tags ct ON ct.tag_id = t.id
         GROUP BY t.id
         ORDER BY t.name ASC`
      )
      .all<Tag>(),
    db
      .prepare("SELECT * FROM preferences ORDER BY category ASC, value ASC")
      .all<Preference>(),
    db
      .prepare("SELECT * FROM gifts ORDER BY COALESCE(date, created_at) DESC")
      .all<Gift>(),
    db
      .prepare(
        "SELECT * FROM interactions ORDER BY date DESC, created_at DESC"
      )
      .all<RawInteractionRow>(),
    db
      .prepare("SELECT * FROM relationships ORDER BY created_at ASC")
      .all<Relationship>(),
    db
      .prepare(
        `SELECT t.*,
                c.name AS contact_name, c.nickname AS contact_nickname,
                c.avatar AS contact_avatar, c.circle AS contact_circle
         FROM tasks t
         LEFT JOIN contacts c ON c.id = t.contact_id
         ORDER BY t.area ASC, t.status ASC, t.position ASC`
      )
      .all<TRawTask>(),
    db
      .prepare("SELECT * FROM subscriptions ORDER BY status ASC, name ASC")
      .all<Subscription>(),
    db
      .prepare(
        `SELECT d.*,
                c.name AS contact_name, c.nickname AS contact_nickname,
                c.avatar AS contact_avatar, c.circle AS contact_circle
         FROM debts d
         LEFT JOIN contacts c ON c.id = d.contact_id
         ORDER BY d.status ASC, d.date DESC`
      )
      .all<TRawDebt>(),
  ]);

  const contacts: Contact[] = contactsRes.results.map((raw) => ({
    ...raw,
    is_me: Boolean(raw.is_me),
  }));
  const tagMap = await helpers.getTagsForContacts(
    db,
    contacts.map((ct) => ct.id)
  );
  const contactById = new Map(contacts.map((ct) => [ct.id, ct]));

  const prefsByContact = new Map<string, Preference[]>();
  for (const p of prefsRes.results) {
    const arr = prefsByContact.get(p.contact_id) ?? [];
    arr.push(p);
    prefsByContact.set(p.contact_id, arr);
  }

  const giftsByContact = new Map<string, Gift[]>();
  for (const g of giftsRes.results) {
    const arr = giftsByContact.get(g.contact_id) ?? [];
    arr.push(g);
    giftsByContact.set(g.contact_id, arr);
  }

  const interByContact = new Map<string, Interaction[]>();
  for (const rawI of interRes.results) {
    const normalized: Interaction = {
      ...rawI,
      speaker: rawI.speaker === "contact" ? "contact" : "me",
      pending_done: Boolean(rawI.pending_done),
    };
    const arr = interByContact.get(normalized.contact_id) ?? [];
    arr.push(normalized);
    interByContact.set(normalized.contact_id, arr);
  }

  const relsByContact = new Map<string, Relationship[]>();
  for (const r of relsRes.results) {
    const otherForA = contactById.get(r.contact_b_id);
    if (otherForA) {
      const arr = relsByContact.get(r.contact_a_id) ?? [];
      arr.push({
        ...r,
        other_contact: {
          id: otherForA.id,
          name: otherForA.name,
          nickname: otherForA.nickname,
          avatar: otherForA.avatar,
          circle: otherForA.circle as Circle,
        },
      });
      relsByContact.set(r.contact_a_id, arr);
    }
    const otherForB = contactById.get(r.contact_a_id);
    if (otherForB) {
      const arr = relsByContact.get(r.contact_b_id) ?? [];
      arr.push({
        ...r,
        other_contact: {
          id: otherForB.id,
          name: otherForB.name,
          nickname: otherForB.nickname,
          avatar: otherForB.avatar,
          circle: otherForB.circle as Circle,
        },
      });
      relsByContact.set(r.contact_b_id, arr);
    }
  }

  const debts = debtsRes.results.map(helpers.hydrateDebtRow);
  const debtsByContact = new Map<string, Debt[]>();
  for (const d of debts) {
    const arr = debtsByContact.get(d.contact_id) ?? [];
    arr.push(d);
    debtsByContact.set(d.contact_id, arr);
  }

  const detailedContacts: ContactDetail[] = contacts.map((ct) => ({
    ...ct,
    tags: tagMap.get(ct.id) ?? [],
    preferences: prefsByContact.get(ct.id) ?? [],
    gifts: giftsByContact.get(ct.id) ?? [],
    interactions: interByContact.get(ct.id) ?? [],
    relationships: relsByContact.get(ct.id) ?? [],
    debts: debtsByContact.get(ct.id) ?? [],
  }));

  const tasks = tasksRes.results.map(helpers.hydrateTaskRow);

  const safeAll = async <T>(sql: string): Promise<T[]> => {
    try {
      const res = await db.prepare(sql).all<T>();
      return res.results;
    } catch {
      return [];
    }
  };

  const [
    financeCategories,
    financeTransactions,
    savingsGoals,
    savingsGoalEntries,
    taskMonsters,
    rawHabits,
    rawHabitLogs,
  ] = await Promise.all([
    safeAll<FinanceCategory>(
      "SELECT * FROM finance_categories ORDER BY type ASC, sort_order ASC, name ASC"
    ),
    safeAll<FinanceTransaction>(
      "SELECT * FROM finance_transactions ORDER BY date DESC, created_at DESC"
    ),
    safeAll<SavingsGoal>(
      "SELECT * FROM savings_goals ORDER BY created_at DESC"
    ),
    safeAll<SavingsGoalEntry>(
      "SELECT * FROM savings_goal_entries ORDER BY date DESC, created_at DESC"
    ),
    safeAll<TaskMonster>("SELECT * FROM task_monsters ORDER BY area ASC"),
    safeAll<RawHabitRow>(
      "SELECT * FROM habits ORDER BY sort_order ASC, created_at ASC"
    ),
    safeAll<RawHabitLogRow>(
      "SELECT * FROM habit_logs ORDER BY date DESC, habit_id ASC"
    ),
  ]);

  const habits: Habit[] = rawHabits.map((h) => ({
    ...h,
    archived: Boolean(h.archived),
  }));
  const habitLogs: HabitLog[] = rawHabitLogs.map((l) => ({
    ...l,
    completed: Boolean(l.completed),
  }));

  return {
    exported_at: new Date().toISOString(),
    version: "1.4",
    stats: {
      contacts: contacts.length,
      tags: tagsRes.results.length,
      preferences: prefsRes.results.length,
      gifts: giftsRes.results.length,
      interactions: interRes.results.length,
      relationships: relsRes.results.length,
      tasks: tasks.length,
      subscriptions: subsRes.results.length,
      debts: debts.length,
      finance_categories: financeCategories.length,
      finance_transactions: financeTransactions.length,
      savings_goals: savingsGoals.length,
      savings_goal_entries: savingsGoalEntries.length,
      task_monsters: taskMonsters.length,
      habits: habits.length,
      habit_logs: habitLogs.length,
    },
    contacts: detailedContacts,
    tags: tagsRes.results,
    relationships: relsRes.results,
    tasks,
    subscriptions: subsRes.results,
    debts,
    finance_categories: financeCategories,
    finance_transactions: financeTransactions,
    savings_goals: savingsGoals,
    savings_goal_entries: savingsGoalEntries,
    task_monsters: taskMonsters,
    habits,
    habit_logs: habitLogs,
  };
}

export function renderExportMarkdown(bundle: ExportBundle): string {
  const lines: string[] = [];
  lines.push("# CRM Personal — Exportación");
  lines.push("");
  lines.push(`- **Fecha de exportación:** ${bundle.exported_at.slice(0, 10)}`);
  lines.push(`- **Versión de respaldo:** ${bundle.version}`);
  lines.push(
    `- **Resumen:** ${bundle.stats.contacts} contactos, ${bundle.stats.interactions} charlas, ${bundle.stats.gifts} regalos, ${bundle.stats.relationships} relaciones, ${bundle.stats.tasks} tareas, ${bundle.stats.habits ?? 0} hábitos`
  );
  lines.push("");

  for (const circle of CIRCLES) {
    const group = bundle.contacts.filter((ct) => ct.circle === circle);
    if (group.length === 0) continue;

    lines.push(`## ${circle} (${group.length})`);
    lines.push("");

    for (const ct of group) {
      const baseTitle = ct.nickname ? `${ct.name} ("${ct.nickname}")` : ct.name;
      const title = ct.is_me ? `${baseTitle} [Mi perfil]` : baseTitle;
      lines.push(`### ${title}`);
      lines.push("");

      const meta: string[] = [];
      if (ct.city) meta.push(`- **Ciudad:** ${ct.city}`);
      if (ct.birthday) meta.push(`- **Cumpleaños:** ${ct.birthday}`);
      if (ct.phone) meta.push(`- **Teléfono:** ${ct.phone}`);
      if (ct.email) meta.push(`- **Correo:** ${ct.email}`);
      if (ct.how_we_met) meta.push(`- **Cómo nos conocimos:** ${ct.how_we_met}`);
      if (ct.ideal_contact_frequency_days) {
        meta.push(
          `- **Frecuencia ideal:** cada ${ct.ideal_contact_frequency_days} días`
        );
      }
      if (ct.last_contact_at) {
        meta.push(`- **Último contacto:** ${ct.last_contact_at}`);
      }
      if (ct.tags.length > 0) {
        meta.push(
          `- **Etiquetas:** ${ct.tags.map((t) => `#${t.name}`).join(", ")}`
        );
      }
      if (meta.length > 0) {
        lines.push(...meta);
        lines.push("");
      }

      if (ct.notes) {
        lines.push(`> ${ct.notes.replace(/\r?\n/g, "\n> ")}`);
        lines.push("");
      }

      if (ct.preferences.length > 0) {
        lines.push("**Gustos y preferencias:**");
        for (const p of ct.preferences) {
          lines.push(
            `- ${p.category}: ${p.value}${p.notes ? ` (${p.notes})` : ""}`
          );
        }
        lines.push("");
      }

      if (ct.gifts.length > 0) {
        lines.push("**Regalos:**");
        for (const g of ct.gifts) {
          const dir = g.direction === "given" ? "Dado" : "Recibido";
          const stars =
            typeof g.reaction_rating === "number" && g.reaction_rating > 0
              ? `${g.reaction_rating}/5★`
              : null;
          const details = [g.occasion, g.date, g.stage ?? g.status, stars]
            .filter(Boolean)
            .join(" · ");
          lines.push(`- [${dir}] ${g.item}${details ? ` (${details})` : ""}`);
        }
        lines.push("");
      }

      if (ct.interactions.length > 0) {
        lines.push("**Charlas:**");
        for (const i of ct.interactions) {
          const ch = i.channel ? ` (${i.channel})` : "";
          const pending = i.pending_topics
            ? ` — *Pendiente${i.pending_done ? " (resuelto)" : ""}:* ${i.pending_topics}`
            : "";
          lines.push(`- ${i.date}${ch}: ${i.summary}${pending}`);
        }
        lines.push("");
      }

      if (ct.relationships.length > 0) {
        lines.push("**Relaciones:**");
        for (const r of ct.relationships) {
          const other = r.other_contact?.name ?? "Contacto";
          lines.push(
            `- ${r.relation_type} con ${other}${r.notes ? ` (${r.notes})` : ""}`
          );
        }
        lines.push("");
      }
    }
  }

  if (bundle.tasks.length > 0) {
    lines.push(`## Tareas Kanban (${bundle.tasks.length})`);
    lines.push("");
    const statusLabels: Record<TaskStatus, string> = {
      todo: "Por hacer",
      in_progress: "En curso",
      waiting: "En espera",
      done: "Hecho",
    };
    for (const area of TASK_AREAS) {
      const group = bundle.tasks.filter((t) => t.area === area);
      if (group.length === 0) continue;
      lines.push(`### ${area} (${group.length})`);
      lines.push("");
      for (const t of group) {
        const check = t.status === "done" ? "x" : " ";
        const meta = [
          statusLabels[t.status],
          `prioridad ${t.priority}`,
          t.due_date ? `vence ${t.due_date}` : null,
          t.contact ? `con ${t.contact.name}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        lines.push(`- [${check}] **${t.title}** (${meta})`);
        if (t.description) {
          lines.push(`  - ${t.description}`);
        }
      }
      lines.push("");
    }
  }

  if (bundle.habits && bundle.habits.length > 0) {
    lines.push(`## Jardín de Hábitos (${bundle.habits.length})`);
    lines.push("");
    for (const h of bundle.habits) {
      const unit = h.unit_label ? ` ${h.unit_label}` : "";
      const state = h.archived ? "archivado" : "activo";
      lines.push(
        `- **${h.name}** (${h.area} · meta ${h.target_value}${unit} · ${state})`
      );
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

export function registerBackupRoutes<
  E extends { DB: D1Database },
  TRawTask,
  TRawDebt,
>(
  app: Hono<{ Bindings: E }>,
  helpers: BackupHelpers<TRawTask, TRawDebt>
): void {
  app.get("/api/export/json", async (c) => {
    const bundle = await buildExportBundle(c.env.DB, helpers);
    await recordSecurityEvent(
      c.env.DB,
      "export_json",
      getClientIp(c),
      getClientCountry(c),
      `v${bundle.version}: ${bundle.stats.contacts} contactos`
    );
    const filename = `crm-personal-${helpers.todayISO()}.json`;
    return new Response(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  });

  app.get("/api/export/markdown", async (c) => {
    const bundle = await buildExportBundle(c.env.DB, helpers);
    await recordSecurityEvent(
      c.env.DB,
      "export_markdown",
      getClientIp(c),
      getClientCountry(c),
      `v${bundle.version}: ${bundle.stats.contacts} contactos`
    );
    const md = renderExportMarkdown(bundle);
    const filename = `crm-personal-${helpers.todayISO()}.md`;
    return new Response(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  });
}
