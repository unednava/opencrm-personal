import type {
  CaptureProposal,
  Circle,
  GiftDirection,
  GiftStatus,
} from "../shared/types";
import { CIRCLES } from "../shared/types";

interface ContactCandidate {
  id: string;
  name: string;
  nickname: string | null;
  circle: Circle;
  is_me?: boolean;
}

export interface OwnerCaptureContext {
  meId: string;
  meName: string;
  relations: Array<{
    contactId: string;
    contactName: string;
    role: string;
  }>;
}

export interface WorkersAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoISO(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function matchExistingContact(
  text: string,
  contacts: ContactCandidate[],
  ownerContext?: OwnerCaptureContext | null
): ContactCandidate | null {
  const norm = normalizeText(text);
  let best: { contact: ContactCandidate; score: number } | null = null;

  // Preferir contactos distintos al perfil dueño salvo que no haya otra coincidencia.
  const nonMeContacts = ownerContext
    ? contacts.filter((c) => c.id !== ownerContext.meId && !c.is_me)
    : contacts;
  const searchPool = nonMeContacts.length > 0 ? nonMeContacts : contacts;

  for (const contact of searchPool) {
    const candidates: Array<{ term: string; bonus: number }> = [
      { term: contact.name, bonus: 10 },
    ];
    if (contact.nickname) {
      candidates.push({ term: contact.nickname, bonus: 8 });
    }
    const firstName = contact.name.split(/\s+/)[0];
    if (firstName && firstName.length >= 3) {
      candidates.push({ term: firstName, bonus: 4 });
    }

    for (const { term, bonus } of candidates) {
      const nTerm = normalizeText(term);
      if (nTerm.length < 2) continue;
      const escaped = nTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (re.test(norm)) {
        const score = nTerm.length + bonus;
        if (!best || score > best.score) {
          best = { contact, score };
        }
      }
    }
  }

  if (best) return best.contact;

  // Nivel 3: si hay "Mi perfil" con relaciones, resolver frases en primera persona
  // como "mi mamá", "mi pareja", "mi hermano", "mi jefe", etc.
  if (ownerContext && ownerContext.relations.length > 0) {
    const KINSHIP_SYNONYMS: Array<{ patterns: RegExp[]; roles: string[] }> = [
      {
        patterns: [/\bmi\s+(mama|madre|mami|vieja)\b/i],
        roles: ["madre", "mama", "padre/madre"],
      },
      {
        patterns: [/\bmi\s+(papa|padre|papi|viejo)\b/i],
        roles: ["padre", "papa", "padre/madre"],
      },
      {
        patterns: [/\bmi\s+(pareja|esposa|esposo|novia|novio|conyuge)\b/i],
        roles: ["pareja", "esposo/a", "esposo", "esposa", "novio/a", "novio", "novia"],
      },
      {
        patterns: [/\bmi\s+(hermano|hermana)\b/i],
        roles: ["hermano/a", "hermano", "hermana"],
      },
      {
        patterns: [/\bmi\s+(hijo|hija)\b/i],
        roles: ["hijo/a", "hijo", "hija"],
      },
      {
        patterns: [/\bmi\s+(abuelo|abuela)\b/i],
        roles: ["abuelo/a", "abuelo", "abuela"],
      },
      {
        patterns: [/\bmi\s+(tio|tia)\b/i],
        roles: ["tio/a", "tio", "tia"],
      },
      {
        patterns: [/\bmi\s+(primo|prima)\b/i],
        roles: ["primo/a", "primo", "prima"],
      },
      {
        patterns: [/\bmi\s+(sobrino|sobrina)\b/i],
        roles: ["sobrino/a", "sobrino", "sobrina"],
      },
      {
        patterns: [/\bmi\s+(jefe|jefa)\b/i],
        roles: ["jefe/a", "jefe", "jefa"],
      },
      {
        patterns: [/\bmi\s+(mentor|mentora)\b/i],
        roles: ["mentor/a", "mentor", "mentora"],
      },
      {
        patterns: [/\bmi\s+(suegro|suegra)\b/i],
        roles: ["suegro/a", "suegro", "suegra"],
      },
      {
        patterns: [/\bmi\s+(mejor\s+amig[oa]|amig[oa])\b/i],
        roles: ["amigo/a", "amigo", "amiga"],
      },
      {
        patterns: [/\bmi\s+(colega|companero|companera)\b/i],
        roles: ["colega"],
      },
    ];

    for (const group of KINSHIP_SYNONYMS) {
      if (!group.patterns.some((re) => re.test(norm))) continue;
      const matchedRel = ownerContext.relations.find((rel) =>
        group.roles.includes(normalizeText(rel.role))
      );
      if (matchedRel) {
        const found = searchPool.find((c) => c.id === matchedRel.contactId);
        if (found) return found;
      }
    }
  }

  return null;
}

function detectCircle(text: string): Circle {
  const norm = normalizeText(text);
  if (
    /\b(mama|papa|hermano|hermana|primo|prima|tio|tia|abuelo|abuela|familia|sobrino|sobrina|esposa|esposo)\b/.test(
      norm
    )
  ) {
    return "Familia";
  }
  if (
    /\b(trabajo|oficina|jefe|colega|cliente|empresa|proyecto|equipo|compañero de trabajo)\b/.test(
      norm
    )
  ) {
    return "Trabajo";
  }
  if (/\b(conoci a|conocido|conocida|me presentaron)\b/.test(norm)) {
    return "Conocidos";
  }
  return "Amigos";
}

function detectChannel(text: string): string {
  const norm = normalizeText(text);
  if (/\b(whatsapp|wsp|wa|mensaje|mensajee|escribio|escribi|chat)\b/.test(norm)) {
    return "WhatsApp";
  }
  if (/\b(llame|llamada|telefono|hablamos por telefono)\b/.test(norm)) {
    return "Llamada";
  }
  if (/\b(zoom|meet|videollamada|video|teams)\b/.test(norm)) {
    return "Video";
  }
  if (/\b(correo|email|mail)\b/.test(norm)) {
    return "Correo";
  }
  return "En persona";
}

function detectDate(text: string): string {
  const isoMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (isoMatch) return isoMatch[1];
  const norm = normalizeText(text);
  if (/\banteayer\b/.test(norm)) return daysAgoISO(2);
  if (/\bayer\b/.test(norm)) return daysAgoISO(1);
  return todayISO();
}

function inferPreferenceCategory(value: string): string {
  const norm = normalizeText(value);
  if (/\b(alergi|intoleran|no puede comer|no come)\b/.test(norm)) return "Alergias";
  if (/\b(cafe|te|matcha|vino|cerveza|mezcal|agua|jugo|bebida|espresso)\b/.test(norm)) {
    return "Bebida";
  }
  if (/\b(pizza|sushi|tacos|pasta|chocolate|pozole|comida|postre|helado|dulce|picante|vegetari)\b/.test(norm)) {
    return "Comida";
  }
  if (/\b(jazz|rock|musica|guitarra|piano|concierto|vinilo|salsa|pop|banda)\b/.test(norm)) {
    return "Música";
  }
  if (/\b(futbol|tenis|correr|ciclismo|gym|natacion|senderismo|f1|formula 1|deporte)\b/.test(norm)) {
    return "Deportes";
  }
  if (/\b(libro|leer|novela|cine|pelicula|serie|videojuego|fotografia|viajar|jardineria)\b/.test(norm)) {
    return "Hobbies";
  }
  return "Gustos";
}

function extractNewContactName(text: string): string | null {
  const patterns = [
    /(?:[Cc]onoc[ií]\s+a|[Mm]e presentaron\s+a|[Nn]uevo contacto[:\s]+|[Aa]gregar\s+a)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)/,
    /(?:[Cc]on\s+)([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function extractCity(text: string): string | null {
  const m =
    /(?:vive en|es de|en la ciudad de)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})/.exec(
      text
    );
  return m?.[1]?.trim() ?? null;
}

function extractPendingTopics(text: string): string | null {
  const patterns = [
    /(?:pendiente[s]?[:\s-]+|falta\s+|recordar\s+|tengo que\s+|quede en\s+|qued[eé] en\s+)([^.\n;]+)/i,
    /(?:preguntarle|mandarle|enviarle|pasarle|compartirle|llamarle)\s+([^.\n;,]+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const phrase = (m[0] ?? "").replace(/^pendiente[s]?[:\s-]+/i, "").trim();
      if (phrase.length >= 4) return phrase;
    }
  }
  return null;
}

function extractPreferences(
  text: string
): Array<{ category: string; value: string; notes: string | null }> {
  const results: Array<{ category: string; value: string; notes: string | null }> = [];
  const regex =
    /(?:le encanta[n]?|le gusta[n]?|es fan de|prefiere|ama|es al[eé]rgic[oa] a)\s+([^.,;\n]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const rawVal = match[1].trim().replace(/^(el|la|los|las)\s+/i, "");
    if (rawVal.length >= 2 && rawVal.length <= 100) {
      const full = match[0];
      const category = /al[eé]rgic/i.test(full)
        ? "Alergias"
        : inferPreferenceCategory(rawVal);
      if (!results.some((r) => r.value.toLowerCase() === rawVal.toLowerCase())) {
        results.push({ category, value: rawVal, notes: null });
      }
    }
  }
  return results;
}

function extractGifts(
  text: string
): Array<{
  direction: GiftDirection;
  item: string;
  occasion: string | null;
  status: GiftStatus;
}> {
  const results: Array<{
    direction: GiftDirection;
    item: string;
    occasion: string | null;
    status: GiftStatus;
  }> = [];

  const patterns: Array<{
    re: RegExp;
    direction: GiftDirection;
    status: GiftStatus;
  }> = [
    {
      re: /(?:idea de regalo[:\s-]+|para regalarle|regalarle|buen regalo[:\s-]+)\s*([^.,;\n]+)/gi,
      direction: "given",
      status: "idea",
    },
    {
      re: /(?:le regal[eé]|le di de regalo)\s+([^.,;\n]+)/gi,
      direction: "given",
      status: "completed",
    },
    {
      re: /(?:me regal[oó]|me dio de regalo)\s+([^.,;\n]+)/gi,
      direction: "received",
      status: "completed",
    },
  ];

  const occasionMatch = /\b(cumplea[ñn]os|navidad|aniversario|boda|d[ií]a de las madres)\b/i.exec(
    text
  );
  const occasion = occasionMatch ? occasionMatch[1] : null;

  for (const { re, direction, status } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const item = m[1].trim().replace(/^(un|una|unos|unas)\s+/i, "");
      if (item.length >= 2 && item.length <= 120) {
        if (!results.some((g) => g.item.toLowerCase() === item.toLowerCase())) {
          results.push({ direction, item, occasion, status });
        }
      }
    }
  }
  return results;
}

export function parseCaptureDeterministic(
  text: string,
  contacts: ContactCandidate[],
  ownerContext?: OwnerCaptureContext | null
): CaptureProposal {
  const trimmed = text.trim();
  const matched = matchExistingContact(trimmed, contacts, ownerContext);
  const newName = matched ? null : extractNewContactName(trimmed);
  const preferences = extractPreferences(trimmed);
  const gifts = extractGifts(trimmed);
  const pendingTopics = extractPendingTopics(trimmed);

  return {
    source: "rules",
    raw_text: trimmed,
    contact: matched
      ? {
          mode: "existing",
          id: matched.id,
          name: matched.name,
          circle: matched.circle,
          city: null,
        }
      : {
          mode: "new",
          id: null,
          name: newName ?? "",
          circle: detectCircle(trimmed),
          city: extractCity(trimmed),
        },
    interaction: {
      include: true,
      date: detectDate(trimmed),
      channel: detectChannel(trimmed),
      summary: trimmed,
      pending_topics: pendingTopics,
    },
    preferences,
    gifts,
  };
}

function isValidCircle(value: unknown): value is Circle {
  return typeof value === "string" && (CIRCLES as string[]).includes(value);
}

/**
 * Tries Cloudflare Workers AI when bound; always falls back cleanly to the
 * deterministic Spanish parser so local dev and free-tier overflows never fail.
 */
export async function parseCaptureWithAiFallback(
  text: string,
  contacts: ContactCandidate[],
  ai?: WorkersAiBinding,
  ownerContext?: OwnerCaptureContext | null
): Promise<CaptureProposal> {
  const baseline = parseCaptureDeterministic(text, contacts, ownerContext);
  if (!ai) return baseline;

  try {
    const nonMe = ownerContext
      ? contacts.filter((c) => c.id !== ownerContext.meId && !c.is_me)
      : contacts;
    const contactNames = nonMe
      .slice(0, 60)
      .map((c) => (c.nickname ? `${c.name} (${c.nickname})` : c.name))
      .join(", ");

    const ownerRelationsLine =
      ownerContext && ownerContext.relations.length > 0
        ? `\nDueño del CRM: ${ownerContext.meName}. Relaciones directas del dueño (úsalas si el texto dice "mi mamá", "mi pareja", etc.): ${ownerContext.relations
            .slice(0, 25)
            .map((r) => `${r.contactName} = ${r.role}`)
            .join(", ")}.`
        : ownerContext
          ? `\nDueño del CRM: ${ownerContext.meName} (no lo elijas como contacto de la charla salvo que se hable solo de sí mismo).`
          : "";

    const systemPrompt = `Eres un asistente que extrae datos estructurados en español para un CRM personal.
Devuelve SOLO un objeto JSON válido (sin markdown ni texto extra) con esta forma exacta:
{
  "contact_name": "nombre de la persona mencionada o cadena vacía",
  "circle": "Familia" | "Amigos" | "Conocidos" | "Trabajo",
  "city": "ciudad o null",
  "interaction": {
    "date": "YYYY-MM-DD",
    "channel": "En persona" | "WhatsApp" | "Llamada" | "Video" | "Correo",
    "summary": "resumen breve y claro de la charla",
    "pending_topics": "tema pendiente para la próxima vez o null"
  },
  "preferences": [{"category": "Comida|Bebida|Música|Deportes|Hobbies|Alergias|Gustos", "value": "texto", "notes": null}],
  "gifts": [{"direction": "given"|"received", "item": "artículo", "occasion": "ocasión o null", "status": "idea"|"planned"|"completed"}]
}
Hoy es ${todayISO()}. Contactos existentes: ${contactNames || "ninguno"}.${ownerRelationsLine}`;

    const rawResp = (await ai.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text.trim() },
      ],
      max_tokens: 450,
      temperature: 0.1,
    })) as { response?: string } | null;

    const content = rawResp?.response?.trim();
    if (!content) return baseline;

    const jsonMatch = /\{[\s\S]*\}/.exec(content);
    if (!jsonMatch) return baseline;
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

    const aiName =
      typeof parsed.contact_name === "string" ? parsed.contact_name.trim() : "";
    const matched =
      (aiName ? matchExistingContact(aiName, contacts, ownerContext) : null) ??
      matchExistingContact(text, contacts, ownerContext);

    const inter =
      parsed.interaction && typeof parsed.interaction === "object"
        ? (parsed.interaction as Record<string, unknown>)
        : null;

    const prefs = Array.isArray(parsed.preferences)
      ? parsed.preferences
          .filter(
            (p): p is Record<string, unknown> =>
              Boolean(p) &&
              typeof p === "object" &&
              typeof (p as Record<string, unknown>).value === "string" &&
              ((p as Record<string, unknown>).value as string).trim().length > 0
          )
          .map((p) => ({
            category:
              typeof p.category === "string" && p.category.trim()
                ? p.category.trim()
                : inferPreferenceCategory(String(p.value)),
            value: String(p.value).trim(),
            notes:
              typeof p.notes === "string" && p.notes.trim()
                ? p.notes.trim()
                : null,
          }))
      : baseline.preferences;

    const gifts = Array.isArray(parsed.gifts)
      ? parsed.gifts
          .filter(
            (g): g is Record<string, unknown> =>
              Boolean(g) &&
              typeof g === "object" &&
              typeof (g as Record<string, unknown>).item === "string" &&
              ((g as Record<string, unknown>).item as string).trim().length > 0
          )
          .map((g) => ({
            direction: (g.direction === "received"
              ? "received"
              : "given") as GiftDirection,
            item: String(g.item).trim(),
            occasion:
              typeof g.occasion === "string" && g.occasion.trim()
                ? g.occasion.trim()
                : null,
            status: (g.status === "idea" || g.status === "planned"
              ? g.status
              : "completed") as GiftStatus,
          }))
      : baseline.gifts;

    return {
      source: "workers-ai",
      raw_text: text.trim(),
      contact: matched
        ? {
            mode: "existing",
            id: matched.id,
            name: matched.name,
            circle: matched.circle,
            city: null,
          }
        : {
            mode: "new",
            id: null,
            name: aiName || baseline.contact.name,
            circle: isValidCircle(parsed.circle)
              ? parsed.circle
              : baseline.contact.circle,
            city:
              typeof parsed.city === "string" && parsed.city.trim()
                ? parsed.city.trim()
                : baseline.contact.city,
          },
      interaction: {
        include: true,
        date:
          typeof inter?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inter.date)
            ? inter.date
            : baseline.interaction.date,
        channel:
          typeof inter?.channel === "string" && inter.channel.trim()
            ? inter.channel.trim()
            : baseline.interaction.channel,
        summary:
          typeof inter?.summary === "string" && inter.summary.trim()
            ? inter.summary.trim()
            : baseline.interaction.summary,
        pending_topics:
          typeof inter?.pending_topics === "string" &&
          inter.pending_topics.trim()
            ? inter.pending_topics.trim()
            : baseline.interaction.pending_topics,
      },
      preferences: prefs,
      gifts,
    };
  } catch {
    return baseline;
  }
}
