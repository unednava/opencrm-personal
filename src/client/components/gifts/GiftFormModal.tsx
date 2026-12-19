import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import type {
  ContactDetail,
  Gift,
  GiftDirection,
  GiftStage,
} from "../../../shared/types";
import { api } from "../../lib/api";
import { resolveGiftStage } from "../../lib/giftStore";
import { todayISO } from "../../lib/format";
import { btnPrimary, btnSecondary, cx, inputCls, labelCls } from "../../lib/ui";
import { Modal } from "../Modal";
import { ContactPicker, type ContactOption } from "../ContactPicker";
import { useToast } from "../../lib/toast";
import {
  firstName,
  OCCASIONS,
  STAGE_LABEL,
  STAGE_STATUS,
} from "./giftMeta";

export function GiftFormModal({
  contact,
  gift,
  initialStage,
  onClose,
  onSaved,
}: {
  contact: ContactDetail;
  gift: Gift | null;
  initialStage?: GiftStage;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isMe = Boolean(contact.is_me);
  const name = firstName(contact.name);
  const isEditing = Boolean(gift);

  const [direction, setDirection] = useState<GiftDirection>(
    gift?.direction ?? "given"
  );
  const [item, setItem] = useState(gift?.item ?? "");
  const [stage, setStage] = useState<GiftStage>(
    gift ? resolveGiftStage(gift) : (initialStage ?? "wishlist")
  );
  const [occasion, setOccasion] = useState(gift?.occasion ?? "");
  const [date, setDate] = useState(gift?.date ?? todayISO());
  const [price, setPrice] = useState(
    gift?.price != null ? String(gift.price) : ""
  );
  const [storeName, setStoreName] = useState(gift?.store_name ?? "");
  const [storeUrl, setStoreUrl] = useState(gift?.store_url ?? "");
  const [notes, setNotes] = useState(gift?.notes ?? "");
  const [contactId, setContactId] = useState(
    gift && gift.contact_id !== contact.id ? gift.contact_id : ""
  );
  const [options, setOptions] = useState<ContactOption[] | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isMe) return;
    let cancelled = false;
    api
      .getContacts()
      .then((result) => {
        if (cancelled) return;
        setOptions(
          result.contacts
            .filter((person) => !person.is_me)
            .map((person) => ({
              id: person.id,
              name: person.name,
              nickname: person.nickname,
              avatar: person.avatar,
              circle: person.circle,
              city: person.city,
            }))
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setOptionsError(
          err instanceof Error
            ? err.message
            : "No se pudieron cargar los contactos"
        );
      });
    return () => {
      cancelled = true;
    };
  }, [isMe]);

  const picked = options?.find((option) => option.id === contactId) ?? null;
  const pickedName = picked ? firstName(picked.name) : null;

  const directionOptions: {
    value: GiftDirection;
    emoji: string;
    label: string;
  }[] = isMe
    ? [
        {
          value: "given",
          emoji: "🎁",
          label: pickedName ? `Yo se lo doy a ${pickedName}` : "Yo lo doy",
        },
        {
          value: "received",
          emoji: "💌",
          label: pickedName ? `${pickedName} me lo regaló` : "Me lo regalaron",
        },
      ]
    : [
        { value: "given", emoji: "🎁", label: `Yo se lo doy a ${name}` },
        { value: "received", emoji: "💌", label: `${name} me lo regaló` },
      ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!item.trim()) {
      setError("El nombre del artículo es obligatorio.");
      return;
    }
    const numericPrice = Number(price);
    const payload = {
      direction,
      item: item.trim(),
      occasion: occasion.trim() || null,
      date: date || null,
      status: STAGE_STATUS[stage],
      stage,
      price:
        price.trim() !== "" && Number.isFinite(numericPrice)
          ? numericPrice
          : null,
      notes: notes.trim() || null,
      store_name: storeName.trim() || null,
      store_url: storeUrl.trim() || null,
    };

    setSaving(true);
    try {
      if (gift) {
        await api.updateGift(
          gift.id,
          isMe ? { ...payload, contact_id: contactId || contact.id } : payload
        );
        toast.success("Producto actualizado");
      } else if (isMe && contactId) {
        await api.addGift(contactId, payload);
        toast.success("Producto guardado");
      } else {
        await api.addGift(contact.id, payload);
        toast.success("Producto guardado");
      }
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEditing
            ? "No se pudo actualizar el producto"
            : "No se pudo guardar el producto"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEditing ? "Editar producto" : "Guardar producto / idea"}
      subtitle={
        isMe
          ? isEditing
            ? "Ajusta los datos o cambia la persona a la que pertenece."
            : "Elige con quién es o guárdalo en tu lista de deseos."
          : `Para o de ${contact.name}`
      }
      onClose={onClose}
      size="lg"
      onSubmit={submit}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={cx(btnSecondary, "px-3 py-2 text-[13px]")}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className={cx(btnPrimary, "px-3.5 py-2 text-[13px]")}
          >
            {saving && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
            {isEditing ? "Guardar cambios" : "Guardar producto"}
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {isMe && (
          <div>
            <span className={labelCls}>¿Con quién?</span>
            <ContactPicker
              contacts={options ?? []}
              value={contactId}
              onChange={setContactId}
              allowClear
              clearLabel="Sin persona (solo mi vitrina / lista de deseos)"
              emptyLabel="Sin persona (solo mi vitrina / lista de deseos)"
              loading={options === null && !optionsError}
              ariaLabel="¿Con quién es el producto?"
            />
            {optionsError && (
              <p className="mt-1 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                {optionsError}
              </p>
            )}
          </div>
        )}

        <div>
          <span className={labelCls}>Dirección</span>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100/80 p-1 dark:bg-white/[0.05]">
            {directionOptions.map((option) => {
              const active = direction === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDirection(option.value)}
                  className={cx(
                    "inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold leading-tight transition active:scale-[0.99] motion-reduce:transition-none sm:text-[12px]",
                    active
                      ? "bg-white text-indigo-700 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
                      : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  )}
                >
                  <span aria-hidden="true">{option.emoji}</span>
                  <span className="min-w-0">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="gift-store-item">
            Artículo *
          </label>
          <input
            id="gift-store-item"
            value={item}
            onChange={(event) => setItem(event.target.value)}
            className={inputCls}
            placeholder="Ej. Libro de fotografía, Audífonos, Kit de sushi…"
            autoFocus
          />
        </div>

        <div>
          <span className={labelCls}>Etapa de la tienda</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {(Object.keys(STAGE_LABEL) as GiftStage[]).map((key) => {
              const active = stage === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStage(key)}
                  className={cx(
                    "inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold transition active:scale-[0.98] motion-reduce:transition-none",
                    active
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200/60 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/25"
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                  )}
                >
                  {key === "wrapped" && <span aria-hidden="true">🎀</span>}
                  <span className="truncate">{STAGE_LABEL[key]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="gift-store-price">
              Precio (US$)
            </label>
            <input
              id="gift-store-price"
              type="number"
              step="0.01"
              min={0}
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className={inputCls}
              placeholder="0"
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="gift-store-date">
              Fecha
            </label>
            <input
              id="gift-store-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <span className={labelCls}>Ocasión</span>
          <div className="flex flex-wrap gap-1.5">
            {OCCASIONS.map((option) => {
              const active = occasion === option.label;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setOccasion(active ? "" : option.label)}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition active:scale-[0.98] motion-reduce:transition-none",
                    active
                      ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200"
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/[0.1] dark:bg-[#2A2723] dark:text-stone-300 dark:hover:bg-[#34302B]"
                  )}
                >
                  <span aria-hidden="true">{option.emoji}</span>
                  {option.label}
                </button>
              );
            })}
          </div>
          <input
            value={occasion}
            onChange={(event) => setOccasion(event.target.value)}
            className={cx(inputCls, "mt-1.5")}
            placeholder="O escribe otra ocasión…"
            aria-label="Otra ocasión"
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="gift-store-name">
              Tienda
            </label>
            <input
              id="gift-store-name"
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              className={inputCls}
              placeholder="Ej. Amazon, Mercado Libre…"
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="gift-store-url">
              Enlace de la tienda
            </label>
            <input
              id="gift-store-url"
              type="url"
              inputMode="url"
              value={storeUrl}
              onChange={(event) => setStoreUrl(event.target.value)}
              className={inputCls}
              placeholder="https://…"
            />
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="gift-store-notes">
            Notas / dedicatoria
          </label>
          <textarea
            id="gift-store-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={2}
            className={cx(inputCls, "resize-y")}
            placeholder="Detalles, talla, color, dónde esconderlo…"
          />
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
