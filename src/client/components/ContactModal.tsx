import { useState, type FormEvent } from "react";
import { Loader2, Save } from "lucide-react";
import type { Circle, Contact, ContactDetail } from "../../shared/types";
import { CIRCLES } from "../../shared/types";
import { api, type ContactPayload } from "../lib/api";
import {
  avatarModeOf,
  isDataImageAvatar,
  isDiceBearAvatar,
  isHttpAvatar,
  isImageAvatar,
  type AvatarMode,
} from "../lib/avatar";
import {
  randomAdventurerConfig,
  serializeAdventurerRecipe,
} from "../lib/dicebear";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { Field } from "./primitives";
import { useToast } from "../lib/toast";
import { AvatarField } from "./AvatarField";
import { Modal } from "./Modal";
import { PhoneInput } from "./PhoneInput";

interface FormState {
  name: string;
  nickname: string;
  circle: Circle;
  birthday: string;
  phone: string;
  email: string;
  city: string;
  howWeMet: string;
  idealFrequency: string;
  lastContact: string;
  notes: string;
  tags: string;
}

function initialState(
  contact: Contact | ContactDetail | null | undefined
): FormState {
  return {
    name: contact?.name ?? "",
    nickname: contact?.nickname ?? "",
    circle: contact?.circle ?? "Amigos",
    birthday: contact?.birthday ?? "",
    phone: contact?.phone ?? "",
    email: contact?.email ?? "",
    city: contact?.city ?? "",
    howWeMet: contact?.how_we_met ?? "",
    idealFrequency:
      contact?.ideal_contact_frequency_days !== null &&
      contact?.ideal_contact_frequency_days !== undefined
        ? String(contact.ideal_contact_frequency_days)
        : "",
    lastContact: contact?.last_contact_at ?? "",
    notes: contact?.notes ?? "",
    tags: contact?.tags?.map((tag) => tag.name).join(", ") ?? "",
  };
}

export function ContactModal({
  contact,
  onClose,
  onSaved,
}: {
  contact?: Contact | ContactDetail | null;
  onClose: () => void;
  onSaved: (contact: Contact) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() => initialState(contact));
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const initialAvatar = contact?.avatar ?? "";
  const [avatarMode, setAvatarMode] = useState<AvatarMode>(() =>
    avatarModeOf(initialAvatar)
  );
  const [avatarRecipe, setAvatarRecipe] = useState(() => {
    if (!contact) return serializeAdventurerRecipe(randomAdventurerConfig());
    return isDiceBearAvatar(initialAvatar) ? initialAvatar : "";
  });
  const [photoData, setPhotoData] = useState(() =>
    isDataImageAvatar(initialAvatar) ? initialAvatar : ""
  );
  const [linkValue, setLinkValue] = useState(() =>
    isHttpAvatar(initialAvatar) ? initialAvatar : ""
  );
  const [emojiValue, setEmojiValue] = useState(() =>
    initialAvatar && !isImageAvatar(initialAvatar) ? initialAvatar : ""
  );
  const isEditing = Boolean(contact);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setNameError("El nombre es obligatorio");
      return;
    }
    setNameError(null);
    setServerError(null);

    let avatar: string | null = null;
    if (avatarMode === "avatar") {
      avatar = avatarRecipe.trim() || null;
    } else if (avatarMode === "photo") {
      avatar = photoData.trim() || null;
    } else if (avatarMode === "link") {
      const url = linkValue.trim();
      if (url && !isHttpAvatar(url)) {
        setAvatarError("El enlace debe empezar por https:// o http://");
        return;
      }
      avatar = url || null;
    } else {
      avatar = emojiValue.trim() || null;
    }
    setAvatarError(null);
    setSaving(true);

    const frequency = Number(form.idealFrequency);
    const payload: ContactPayload = {
      name,
      nickname: form.nickname.trim() || null,
      avatar,
      circle: form.circle,
      birthday: form.birthday || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      city: form.city.trim() || null,
      how_we_met: form.howWeMet.trim() || null,
      ideal_contact_frequency_days:
        form.idealFrequency.trim() && Number.isFinite(frequency) && frequency > 0
          ? Math.floor(frequency)
          : null,
      last_contact_at: form.lastContact || null,
      notes: form.notes.trim() || null,
      tags: form.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };

    try {
      const result = contact
        ? await api.updateContact(contact.id, payload)
        : await api.createContact(payload);
      toast.success(contact ? "Contacto actualizado" : "Contacto creado");
      onSaved(result.contact);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "No se pudo guardar el contacto"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEditing ? "Editar contacto" : "Nuevo contacto"}
      subtitle={
        isEditing
          ? "Actualiza los datos de esta persona."
          : "Añade a alguien a tu círculo y mantén el hilo."
      }
      onClose={onClose}
      size="lg"
      onSubmit={handleSubmit}
      footer={
        <div className="flex items-center justify-between gap-3">
          {serverError ? (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-300">{serverError}</p>
          ) : (
            <p className="hidden text-[11px] text-stone-400 sm:block">
              Los campos con * son obligatorios.
            </p>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className={btnSecondary}
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isEditing ? "Guardar cambios" : "Crear contacto"}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
            Datos básicos
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nombre *">
              <input
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                className={cx(
                  inputCls,
                  nameError && "border-rose-300 focus:border-rose-400"
                )}
                placeholder="Ej. Elena Noguera"
                autoFocus={!isEditing}
              />
              {nameError && (
                <span className="mt-1 block text-[11px] font-medium text-rose-600 dark:text-rose-300">
                  {nameError}
                </span>
              )}
            </Field>
            <Field label="Apodo">
              <input
                value={form.nickname}
                onChange={(event) => update("nickname", event.target.value)}
                className={inputCls}
                placeholder="Ej. Mamá, Charly"
              />
            </Field>

            <Field label="Círculo">
              <select
                value={form.circle}
                onChange={(event) =>
                  update("circle", event.target.value as Circle)
                }
                className={inputCls}
              >
                {CIRCLES.map((circle) => (
                  <option key={circle} value={circle}>
                    {circle}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cumpleaños">
              <input
                type="date"
                value={form.birthday}
                onChange={(event) => update("birthday", event.target.value)}
                className={inputCls}
              />
            </Field>

            <div className="min-w-0 sm:col-span-2">
              <AvatarField
                name={form.name}
                circle={form.circle}
                mode={avatarMode}
                onModeChange={setAvatarMode}
                avatarRecipe={avatarRecipe}
                onAvatarRecipeChange={setAvatarRecipe}
                photoData={photoData}
                onPhotoDataChange={setPhotoData}
                linkValue={linkValue}
                onLinkChange={setLinkValue}
                emojiValue={emojiValue}
                onEmojiChange={setEmojiValue}
                error={avatarError}
                onClearError={() => setAvatarError(null)}
              />
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
            Contacto
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Teléfono">
              <PhoneInput
                value={form.phone}
                onChange={(val) => update("phone", val)}
              />
            </Field>
            <Field label="Correo">
              <input
                type="email"
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                className={inputCls}
                placeholder="nombre@ejemplo.com"
              />
            </Field>
            <Field label="Ciudad">
              <input
                value={form.city}
                onChange={(event) => update("city", event.target.value)}
                className={inputCls}
                placeholder="Caracas, Madrid, CDMX…"
              />
            </Field>
            <Field label="Cómo nos conocimos">
              <input
                value={form.howWeMet}
                onChange={(event) => update("howWeMet", event.target.value)}
                className={inputCls}
                placeholder="Universidad, trabajo, un viaje…"
              />
            </Field>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
            Seguimiento
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              label="Frecuencia ideal (días)"
              hint="Cada cuántos días te gustaría tener contacto."
            >
              <input
                type="number"
                min={1}
                value={form.idealFrequency}
                onChange={(event) =>
                  update("idealFrequency", event.target.value)
                }
                className={inputCls}
                placeholder="Ej. 14"
              />
            </Field>
            <Field label="Último contacto">
              <input
                type="date"
                value={form.lastContact}
                onChange={(event) => update("lastContact", event.target.value)}
                className={inputCls}
              />
            </Field>
            <Field
              label="Etiquetas"
              className="sm:col-span-2"
              hint="Sepáralas con comas. Se crean automáticamente si no existen."
            >
              <input
                value={form.tags}
                onChange={(event) => update("tags", event.target.value)}
                className={inputCls}
                placeholder="Café, Tecnología, Misma ciudad"
              />
            </Field>
            <Field label="Notas generales" className="sm:col-span-2">
              <textarea
                value={form.notes}
                onChange={(event) => update("notes", event.target.value)}
                rows={3}
                className={cx(inputCls, "resize-y")}
                placeholder="Lo que quieres recordar de esta persona…"
              />
            </Field>
          </div>
        </section>
      </div>
    </Modal>
  );
}
