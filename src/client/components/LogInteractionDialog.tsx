import { useState, type FormEvent } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import type { Circle } from "../../shared/types";
import { api } from "../lib/api";
import { todayISO } from "../lib/format";
import { CHANNELS, btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { Avatar, Field } from "./primitives";
import { Modal } from "./Modal";
import { useToast } from "../lib/toast";

export function LogInteractionDialog({
  contact,
  onClose,
  onSaved,
}: {
  contact: { id: string; name: string; avatar: string | null; circle: Circle };
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [channel, setChannel] = useState<string>("WhatsApp");
  const [summary, setSummary] = useState("");
  const [pendingTopics, setPendingTopics] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!summary.trim()) {
      setError("Cuenta brevemente de qué hablaron.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.addInteraction(contact.id, {
        date,
        channel,
        summary: summary.trim(),
        pending_topics: pendingTopics.trim() || null,
      });
      toast.success("Charla registrada");
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar la charla"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Registrar charla"
      subtitle="Se actualizará el último contacto de esta persona."
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={
        <div className="flex items-center justify-end gap-2">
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
              <MessageSquarePlus className="h-4 w-4" />
            )}
            Guardar charla
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-stone-50 dark:bg-[#2A2723]/60 p-3 ring-1 ring-stone-100 dark:ring-white/[0.08]">
          <Avatar
            name={contact.name}
            avatar={contact.avatar}
            circle={contact.circle}
            size="md"
          />
          <div>
            <p className="text-sm font-semibold text-stone-900 dark:text-[#F5F2ED]">
              {contact.name}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">{contact.circle}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Canal">
            <select
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
              className={inputCls}
            >
              {CHANNELS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="¿De qué hablaron? *">
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={3}
            className={cx(inputCls, "resize-y")}
            placeholder="Un resumen breve de la conversación…"
            autoFocus
          />
        </Field>

        <Field
          label="Temas pendientes"
          hint="Opcional. Aparecerá en el panel como pendiente."
        >
          <input
            value={pendingTopics}
            onChange={(event) => setPendingTopics(event.target.value)}
            className={inputCls}
            placeholder="Ej. Preguntar por su entrevista"
          />
        </Field>

        {error && (
          <p className="rounded-xl bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
