/**
 * Parsers puros para importar contactos desde vCard (.vcf) y CSV (.csv)
 * (Google Contacts, iPhone/iCloud y hojas de cálculo en español).
 */

import { CIRCLES, type Circle } from "../../shared/types";

export interface ParsedContactImport {
  name: string;
  nickname: string | null;
  circle?: Circle;
  birthday: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  how_we_met: string | null;
  notes: string | null;
}

function unescapeVCardText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function normalizeBirthday(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const noYear = /^--(\d{2})-?(\d{2})$/.exec(s);
  if (noYear) return `--${noYear[1]}-${noYear[2]}`;
  return null;
}

/**
 * Parsea archivos vCard (.vcf) versión 2.1, 3.0 y 4.0 (iPhone, iCloud, Android, Google).
 */
export function parseVCard(text: string): ParsedContactImport[] {
  // Unfold folded lines (RFC 6350: CRLF + space/tab)
  const unfolded = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const results: ParsedContactImport[] = [];

  for (const rawCard of cards) {
    const endIdx = rawCard.search(/END:VCARD/i);
    const body = endIdx >= 0 ? rawCard.slice(0, endIdx) : rawCard;
    const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);

    let fn = "";
    let structuredName = "";
    let nickname: string | null = null;
    let phone: string | null = null;
    let email: string | null = null;
    let birthday: string | null = null;
    let city: string | null = null;
    let notes: string | null = null;

    for (const line of lines) {
      const colonIdx = line.indexOf(":");
      if (colonIdx <= 0) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const propName = keyPart.split(";")[0].replace(/^ITEM\d+\./, "");
      const val = unescapeVCardText(line.slice(colonIdx + 1));
      if (!val) continue;

      if (propName === "FN" && !fn) {
        fn = val;
      } else if (propName === "N" && !structuredName) {
        const parts = val.split(";").map((p) => p.trim());
        const given = parts[1] ?? "";
        const family = parts[0] ?? "";
        structuredName = [given, family].filter(Boolean).join(" ").trim();
      } else if (propName === "NICKNAME" && !nickname) {
        nickname = val;
      } else if (propName === "TEL" && !phone) {
        phone = val;
      } else if (propName === "EMAIL" && !email) {
        email = val;
      } else if (propName === "BDAY" && !birthday) {
        birthday = normalizeBirthday(val);
      } else if (propName === "ADR" && !city) {
        const adrParts = val.split(";").map((p) => p.trim());
        // RFC 6350 ADR: po;ext;street;locality(city);region;postal;country
        city = adrParts[3] || adrParts[4] || null;
      } else if (propName === "NOTE" && !notes) {
        notes = val;
      }
    }

    const name = (fn || structuredName).trim();
    if (!name) continue;
    results.push({
      name,
      nickname,
      birthday,
      phone,
      email,
      city,
      how_we_met: null,
      notes,
    });
  }

  return results;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

function normHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Parsea archivos CSV de Google Contacts o tablas genéricas en español/inglés.
 */
export function parseContactsCsv(text: string): ParsedContactImport[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map(normHeader);

  const findCol = (...candidates: string[]): number => {
    for (const c of candidates) {
      const exact = headers.findIndex((h) => h === c);
      if (exact >= 0) return exact;
    }
    for (const c of candidates) {
      const partial = headers.findIndex((h) => h.includes(c));
      if (partial >= 0) return partial;
    }
    return -1;
  };

  const nameIdx = findCol("nombre completo", "nombre", "name", "full name");
  const firstIdx = findCol("first name", "primer nombre");
  const lastIdx = findCol("last name", "apellido");
  const nickIdx = findCol("apodo", "nickname");
  const phoneIdx = findCol("telefono", "phone 1 - value", "phone", "celular", "movil");
  const emailIdx = findCol("correo", "e-mail 1 - value", "email", "mail");
  const cityIdx = findCol("ciudad", "address 1 - city", "city");
  const bdayIdx = findCol("cumpleanos", "birthday", "fecha de nacimiento");
  const circleIdx = findCol("circulo", "circle", "grupo");
  const metIdx = findCol("como nos conocimos", "how_we_met");
  const notesIdx = findCol("notas", "notes");

  const results: ParsedContactImport[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (idx: number) => (idx >= 0 && r[idx] ? r[idx].trim() : "");

    let name =
      nameIdx >= 0 && nameIdx !== firstIdx && nameIdx !== lastIdx
        ? get(nameIdx)
        : "";
    if (!name && (firstIdx >= 0 || lastIdx >= 0)) {
      name = [get(firstIdx), get(lastIdx)].filter(Boolean).join(" ").trim();
    }
    if (!name) continue;

    const rawCircle = get(circleIdx);
    const matchedCircle = CIRCLES.find(
      (c) => normHeader(c) === normHeader(rawCircle)
    );

    results.push({
      name,
      nickname: get(nickIdx) || null,
      circle: matchedCircle,
      birthday: normalizeBirthday(get(bdayIdx)),
      phone: get(phoneIdx) || null,
      email: get(emailIdx) || null,
      city: get(cityIdx) || null,
      how_we_met: get(metIdx) || null,
      notes: get(notesIdx) || null,
    });
  }

  return results;
}
