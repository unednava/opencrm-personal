import type { Gift, GiftStage } from "../../shared/types";

export const DEFAULT_GIFT_BUDGET = 100;

export const VALID_STAGES: readonly GiftStage[] = [
  "wishlist",
  "cart",
  "purchased",
  "wrapped",
  "delivered",
] as const;

export function resolveGiftStage(gift: Pick<Gift, "status" | "stage">): GiftStage {
  if (
    gift.stage === "wishlist" ||
    gift.stage === "cart" ||
    gift.stage === "purchased" ||
    gift.stage === "wrapped" ||
    gift.stage === "delivered"
  ) {
    return gift.stage;
  }
  if (gift.status === "idea") return "wishlist";
  if (gift.status === "planned") return "purchased";
  return "delivered";
}

export function safeStoreHref(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function storeDisplayLabel(
  storeName: string | null | undefined,
  storeUrl: string | null | undefined
): string | null {
  const cleanName = storeName?.trim();
  if (cleanName) return cleanName;
  const href = safeStoreHref(storeUrl);
  if (!href) return null;
  try {
    return new URL(href).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

/** Calcula los días restantes hasta el próximo cumpleaños a partir de YYYY-MM-DD o --MM-DD. */
export function daysUntilBirthday(
  birthday: string | null | undefined,
  today: Date = new Date()
): number | null {
  if (!birthday) return null;
  const match = birthday.match(/(?:^\d{4}-|^--)(\d{2})-(\d{2})$/);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const baseToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  let target = new Date(today.getFullYear(), month - 1, day);
  if (target < baseToday) {
    target = new Date(today.getFullYear() + 1, month - 1, day);
  }
  const diffMs = target.getTime() - baseToday.getTime();
  return Math.round(diffMs / 86_400_000);
}

export interface PartitionedGifts {
  wishlist: Gift[];
  cart: Gift[];
  tracking: Gift[];
  delivered: Gift[];
  received: Gift[];
  givenTotal: number;
  receivedTotal: number;
  cartSubtotal: number;
}

export function partitionGifts(gifts: Gift[]): PartitionedGifts {
  const wishlist: Gift[] = [];
  const cart: Gift[] = [];
  const tracking: Gift[] = [];
  const delivered: Gift[] = [];
  const received: Gift[] = [];

  let givenTotal = 0;
  let receivedTotal = 0;
  let cartSubtotal = 0;

  for (const gift of gifts) {
    const price = gift.price ?? 0;
    if (gift.direction === "received") {
      received.push(gift);
      receivedTotal += price;
      continue;
    }

    const stage = resolveGiftStage(gift);
    if (stage === "wishlist") {
      wishlist.push(gift);
    } else if (stage === "cart") {
      cart.push(gift);
      cartSubtotal += price;
    } else if (stage === "purchased" || stage === "wrapped") {
      tracking.push(gift);
      givenTotal += price;
    } else {
      delivered.push(gift);
      givenTotal += price;
    }
  }

  return {
    wishlist,
    cart,
    tracking,
    delivered,
    received,
    givenTotal,
    receivedTotal,
    cartSubtotal,
  };
}

const BUDGET_STORAGE_PREFIX = "crm:gift-budget:";

export function loadContactGiftBudget(contactId: string): number {
  try {
    const raw = window.localStorage.getItem(`${BUDGET_STORAGE_PREFIX}${contactId}`);
    if (!raw) return DEFAULT_GIFT_BUDGET;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_GIFT_BUDGET;
  } catch {
    return DEFAULT_GIFT_BUDGET;
  }
}

export function saveContactGiftBudget(contactId: string, budget: number): void {
  if (!Number.isFinite(budget) || budget <= 0) return;
  try {
    window.localStorage.setItem(
      `${BUDGET_STORAGE_PREFIX}${contactId}`,
      String(Math.round(budget * 100) / 100)
    );
  } catch {
    /* ignore storage quota errors */
  }
}
