import type { GiftStage, GiftStatus } from "../../../shared/types";

export const STAGE_LABEL: Record<GiftStage, string> = {
  wishlist: "Wishlist",
  cart: "Carrito",
  purchased: "Comprado",
  wrapped: "Envuelto",
  delivered: "Entregado",
};

export const STAGE_STATUS: Record<GiftStage, GiftStatus> = {
  wishlist: "idea",
  cart: "planned",
  purchased: "planned",
  wrapped: "planned",
  delivered: "completed",
};

export const OCCASIONS = [
  { label: "Cumpleaños", emoji: "🎂" },
  { label: "Navidad", emoji: "🎄" },
  { label: "Aniversario", emoji: "🎉" },
  { label: "Detalle", emoji: "✨" },
];

export const QUICK_OCCASIONS = [...OCCASIONS, { label: "Otra", emoji: "🎁" }];

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
