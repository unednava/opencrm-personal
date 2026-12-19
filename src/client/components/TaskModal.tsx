import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import type {
  Contact,
  Task,
  TaskArea,
  TaskPriority,
  TaskStatus,
  TaskSubtask,
} from "../../shared/types";
import {
  TASK_AREAS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../../shared/types";
import { api } from "../lib/api";
import {
  TASK_AREA_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from "../lib/tasks";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { emitTasksMonstersChanged } from "../lib/clayMonster";
import { Field } from "./primitives";
import { useToast } from "../lib/toast";
import { Modal } from "./Modal";
import { ContactPicker, type ContactOption } from "./ContactPicker";

/** Lleva al final el contenedor con scroll (cuerpo del modal) para que el
 * desplegable de contactos quede completo a la vista. */
function scrollNearestScrollerToEnd(element: HTMLElement | null) {
  let node = element?.parentElement ?? null;
  while (node) {
    const style = window.getComputedStyle(node);
    if (
      /(auto|scroll)/.test(style.overflowY) &&
      node.scrollHeight > node.clientHeight
    ) {
      node.scrollTop = node.scrollHeight;
      return;
    }
    node = node.parentElement;
  }
}

interface TaskFormState {
  title: string;
  description: string;
  area: TaskArea;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  contactId: string;
}

function initialState(
  task: Task | null,
  defaults?: { status?: TaskStatus; area?: TaskArea }
): TaskFormState {
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    area: task?.area ?? defaults?.area ?? "Personal",
    status: task?.status ?? defaults?.status ?? "todo",
    priority: task?.priority ?? "media",
    dueDate: task?.due_date ?? "",
    contactId: task?.contact_id ?? "",
  };
}

export function TaskModal({
  task = null,
  defaults,
  onClose,
  onSaved,
}: {
  task?: Task | null;
  defaults?: { status?: TaskStatus; area?: TaskArea };
  onClose: () => void;
  onSaved: (task: Task) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<TaskFormState>(() =>
    initialState(task, defaults)
  );
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>(
    () => task?.subtasks ?? []
  );
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const contactFieldRef = useRef<HTMLDivElement | null>(null);
  const isEditing = Boolean(task);

  useEffect(() => {
    let cancelled = false;
    api
      .getContacts()
      .then((result) => {
        if (!cancelled) setContacts(result.contacts);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setContactsError(
            err instanceof Error
              ? err.message
              : "No se pudieron cargar los contactos"
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function update<K extends keyof TaskFormState>(
    key: K,
    value: TaskFormState[K]
  ) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  const currentContactMissing =
    Boolean(task?.contact_id) &&
    contacts !== null &&
    !contacts.some((contact) => contact.id === task?.contact_id);

  // Mantiene visible el contacto actual aunque ya no esté en el directorio.
  const contactOptions: ContactOption[] = [...(contacts ?? [])];
  if (currentContactMissing && task?.contact) {
    contactOptions.push({
      id: task.contact.id,
      name: task.contact.name,
      nickname: task.contact.nickname,
      avatar: task.contact.avatar,
      circle: task.contact.circle,
    });
  }

  function addSubtask() {
    const title = subtaskDraft.trim();
    if (!title) return;
    setSubtasks((previous) => [
      ...previous,
      {
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `step-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: title.slice(0, 160),
        done: false,
      },
    ]);
    setSubtaskDraft("");
  }

  function toggleSubtask(id: string) {
    setSubtasks((previous) =>
      previous.map((step) =>
        step.id === id ? { ...step, done: !step.done } : step
      )
    );
  }

  function removeSubtask(id: string) {
    setSubtasks((previous) => previous.filter((step) => step.id !== id));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setTitleError("El título de la tarea es obligatorio");
      return;
    }
    setTitleError(null);
    setServerError(null);
    setSaving(true);

    try {
      const payload = {
        title,
        description: form.description.trim() || null,
        area: form.area,
        status: form.status,
        priority: form.priority,
        due_date: form.dueDate || null,
        contact_id: form.contactId || null,
        subtasks,
      };
      const result = task
        ? await api.updateTask(task.id, payload)
        : await api.createTask(payload);
      toast.success(task ? "Tarea actualizada" : "Tarea creada");
      emitTasksMonstersChanged();
      onSaved(result.task);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "No se pudo guardar la tarea"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEditing ? "Editar tarea" : "Nueva tarea"}
      subtitle={
        isEditing
          ? "Actualiza los datos o mueve la tarea de columna."
          : "Añade una tarea a tu trabajo, vida personal o proyectos."
      }
      onClose={onClose}
      size="md"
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
              {isEditing ? "Guardar cambios" : "Crear tarea"}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Título *">
          <input
            value={form.title}
            onChange={(event) => update("title", event.target.value)}
            className={cx(
              inputCls,
              titleError && "border-rose-300 focus:border-rose-400"
            )}
            placeholder="Ej. Preparar demo del CRM"
            autoFocus
          />
          {titleError && (
            <span className="mt-1 block text-[11px] font-medium text-rose-600 dark:text-rose-300">
              {titleError}
            </span>
          )}
        </Field>

        <Field label="Descripción">
          <textarea
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            rows={3}
            className={cx(inputCls, "resize-y")}
            placeholder="Detalles, próximos pasos o contexto…"
          />
        </Field>

        <Field
          label="Subtareas (opcional)"
          hint="Pasos internos. La tarjeta mostrará el avance, por ejemplo 2/4."
        >
          <div className="space-y-2">
            {subtasks.length > 0 && (
              <ul className="space-y-1.5">
                {subtasks.map((step) => (
                  <li
                    key={step.id}
                    className="flex items-center gap-2 rounded-xl border border-stone-200/80 bg-white px-2 py-1.5 dark:border-white/[0.08] dark:bg-[#2A2723]/60"
                  >
                    <input
                      type="checkbox"
                      checked={step.done}
                      onChange={() => toggleSubtask(step.id)}
                      aria-label={`Paso ${step.title}`}
                      className="h-4 w-4 shrink-0 rounded border-stone-300 text-indigo-600 accent-indigo-600 dark:border-white/20"
                    />
                    <span
                      className={cx(
                        "min-w-0 flex-1 truncate text-[13px]",
                        step.done
                          ? "text-stone-400 line-through dark:text-stone-500"
                          : "text-stone-700 dark:text-stone-200"
                      )}
                    >
                      {step.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSubtask(step.id)}
                      aria-label={`Eliminar paso ${step.title}`}
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={subtaskDraft}
                onChange={(event) => setSubtaskDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSubtask();
                  }
                }}
                placeholder="Añadir paso..."
                maxLength={160}
                className={cx(inputCls, "py-1.5 text-base sm:text-sm")}
              />
              <button
                type="button"
                onClick={addSubtask}
                disabled={!subtaskDraft.trim()}
                className={cx(
                  btnSecondary,
                  "shrink-0 px-3 py-1.5 text-xs disabled:opacity-50"
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir
              </button>
            </div>
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Área">
            <select
              value={form.area}
              onChange={(event) =>
                update("area", event.target.value as TaskArea)
              }
              className={inputCls}
            >
              {TASK_AREAS.map((area) => (
                <option key={area} value={area}>
                  {TASK_AREA_META[area].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Estado">
            <select
              value={form.status}
              onChange={(event) =>
                update("status", event.target.value as TaskStatus)
              }
              className={inputCls}
            >
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {TASK_STATUS_META[status].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Prioridad">
            <select
              value={form.priority}
              onChange={(event) =>
                update("priority", event.target.value as TaskPriority)
              }
              className={inputCls}
            >
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {TASK_PRIORITY_META[priority].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fecha límite">
            <input
              type="date"
              value={form.dueDate}
              onChange={(event) => update("dueDate", event.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        <Field
          label="Contacto vinculado"
          hint="Opcional. Aparecerá como chip en la tarjeta del tablero."
        >
          <div
            ref={contactFieldRef}
            onClickCapture={() => {
              // El desplegable crece al abrirse: reajustamos tras el render.
              window.setTimeout(
                () => scrollNearestScrollerToEnd(contactFieldRef.current),
                80
              );
            }}
          >
            <ContactPicker
              contacts={contactOptions}
              value={form.contactId}
              onChange={(id) => update("contactId", id)}
              allowClear
              clearLabel="Sin persona vinculada"
              emptyLabel="Sin persona vinculada"
              loading={contacts === null && !contactsError}
              ariaLabel="Contacto vinculado"
            />
          </div>
        </Field>

        {contactsError && (
          <p className="rounded-xl bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            {contactsError}. Puedes guardar la tarea sin contacto.
          </p>
        )}
      </div>
    </Modal>
  );
}
