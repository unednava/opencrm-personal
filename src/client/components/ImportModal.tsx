import { useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { CIRCLES, type Circle } from "../../shared/types";
import { api } from "../lib/api";
import {
  parseContactsCsv,
  parseVCard,
  type ParsedContactImport,
} from "../lib/importParsers";
import { btnPrimary, btnSecondary, cx, inputCls } from "../lib/ui";
import { Avatar } from "./primitives";
import { ConfirmDialog, Modal } from "./Modal";
import { useToast } from "../lib/toast";

type ImportTab = "contacts" | "backup";
type BackupMode = "merge" | "replace";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function countArray(bundle: Record<string, unknown>, key: string): number {
  const value = bundle[key];
  return Array.isArray(value) ? value.length : 0;
}

export function ImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<ImportTab>("contacts");

  /* ---------- Contactos (.vcf / .csv) ---------- */
  const [contactsFile, setContactsFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedContactImport[]>([]);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [defaultCircle, setDefaultCircle] = useState<Circle>("Amigos");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [contactsSaving, setContactsSaving] = useState(false);

  /* ---------- Respaldo (.json) ---------- */
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [bundle, setBundle] = useState<Record<string, unknown> | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [mode, setMode] = useState<BackupMode>("merge");
  const [backupSaving, setBackupSaving] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const backupCounts = useMemo(() => {
    if (!bundle) return null;
    return {
      contacts: countArray(bundle, "contacts"),
      tasks: countArray(bundle, "tasks"),
      subscriptions: countArray(bundle, "subscriptions"),
      debts: countArray(bundle, "debts"),
      relationships: countArray(bundle, "relationships"),
      interactions: countArray(bundle, "interactions"),
    };
  }, [bundle]);

  const preview = parsed.slice(0, 8);
  const remaining = Math.max(parsed.length - preview.length, 0);

  async function readFile(file: File): Promise<string | null> {
    if (file.size > MAX_FILE_BYTES) {
      return null;
    }
    try {
      return await file.text();
    } catch {
      return null;
    }
  }

  async function handleContactsFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setContactsFile(file);
    setParsed([]);
    setContactsError(null);

    if (file.size > MAX_FILE_BYTES) {
      setContactsError(
        `El archivo pesa ${fileSizeLabel(
          file.size
        )}. El máximo es ${fileSizeLabel(MAX_FILE_BYTES)}.`
      );
      return;
    }

    const text = await readFile(file);
    if (text === null) {
      setContactsError("No se pudo leer el archivo. Inténtalo de nuevo.");
      return;
    }

    const isVCard =
      /\.vcf$/i.test(file.name) ||
      /\.vcard$/i.test(file.name) ||
      /BEGIN:VCARD/i.test(text);

    try {
      const list = isVCard ? parseVCard(text) : parseContactsCsv(text);
      if (list.length === 0) {
        setContactsError(
          isVCard
            ? "No se encontraron tarjetas en el archivo vCard."
            : "No se encontraron contactos. Revisa que el CSV tenga encabezados (Nombre, Teléfono, Correo…)."
        );
        return;
      }
      setParsed(list);
    } catch {
      setContactsError("No se pudo interpretar el archivo.");
    }
  }

  async function handleBackupFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBackupFile(file);
    setBundle(null);
    setBackupError(null);

    if (file.size > MAX_FILE_BYTES) {
      setBackupError(
        `El archivo pesa ${fileSizeLabel(
          file.size
        )}. El máximo es ${fileSizeLabel(MAX_FILE_BYTES)}.`
      );
      return;
    }

    const text = await readFile(file);
    if (text === null) {
      setBackupError("No se pudo leer el archivo. Inténtalo de nuevo.");
      return;
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      setBackupError("El archivo no es un JSON válido.");
      return;
    }

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      !Array.isArray((data as Record<string, unknown>).contacts)
    ) {
      setBackupError(
        "El archivo no parece un respaldo de este CRM (falta el arreglo «contacts»)."
      );
      return;
    }

    setBundle(data as Record<string, unknown>);
  }

  async function importContacts() {
    if (contactsSaving || parsed.length === 0) return;
    setContactsSaving(true);
    setContactsError(null);
    try {
      const result = await api.importContacts({
        contacts: parsed.map((contact) => ({
          ...contact,
          circle: contact.circle ?? defaultCircle,
        })),
        skip_duplicates: skipDuplicates,
        default_circle: defaultCircle,
      });
      const skipped = result.skipped
        ? `, ${result.skipped} omitidos${
            skipDuplicates ? " (duplicados)" : ""
          }`
        : "";
      toast.success(
        `${result.imported} ${
          result.imported === 1 ? "contacto importado" : "contactos importados"
        }${skipped}`
      );
      onImported();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudieron importar los contactos";
      setContactsError(message);
      toast.error(message);
    } finally {
      setContactsSaving(false);
    }
  }

  async function runBackupRestore(selected: BackupMode) {
    if (!bundle) throw new Error("Primero selecciona un respaldo válido.");
    const result = await api.importBackup({ mode: selected, bundle });
    const total = result.imported.contacts;
    toast.success(
      selected === "replace"
        ? `Respaldo restaurado: ${total} ${
            total === 1 ? "contacto" : "contactos"
          }`
        : `Respaldo combinado: ${total} ${
            total === 1 ? "contacto nuevo" : "contactos nuevos"
          }`
    );
    onImported();
  }

  async function handleMerge() {
    if (backupSaving) return;
    setBackupSaving(true);
    setBackupError(null);
    try {
      await runBackupRestore("merge");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo restaurar el respaldo";
      setBackupError(message);
      toast.error(message);
    } finally {
      setBackupSaving(false);
    }
  }

  async function handleReplaceConfirmed() {
    try {
      await runBackupRestore("replace");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo restaurar el respaldo";
      setBackupError(message);
      throw err;
    }
  }

  const busy = contactsSaving || backupSaving;

  return (
    <>
      <Modal
        title="Importar / Restaurar"
        subtitle="Contactos del teléfono o una copia de seguridad completa"
        size="lg"
        onClose={onClose}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className={btnSecondary}
            >
              Cancelar
            </button>
            {tab === "contacts" ? (
              <button
                type="button"
                onClick={() => void importContacts()}
                disabled={parsed.length === 0 || contactsSaving}
                className={btnPrimary}
              >
                {contactsSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {parsed.length > 0
                  ? `Importar ${parsed.length} ${
                      parsed.length === 1 ? "contacto" : "contactos"
                    }`
                  : "Importar contactos"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  mode === "replace"
                    ? setConfirmReplace(true)
                    : void handleMerge()
                }
                disabled={!bundle || backupSaving}
                className={
                  mode === "replace"
                    ? "inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-rose-500 dark:hover:bg-rose-400"
                    : btnPrimary
                }
              >
                {backupSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : mode === "replace" ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <Database className="h-4 w-4" />
                )}
                {mode === "replace" ? "Reemplazar todo" : "Combinar respaldo"}
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Tipo de importación"
            className="inline-flex w-full max-w-sm rounded-2xl bg-stone-100/80 p-1 dark:bg-white/[0.06]"
          >
            <TabButton
              active={tab === "contacts"}
              onClick={() => setTab("contacts")}
              icon={<FileText className="h-3.5 w-3.5" />}
              label="Contactos"
            />
            <TabButton
              active={tab === "backup"}
              onClick={() => setTab("backup")}
              icon={<Database className="h-3.5 w-3.5" />}
              label="Respaldo"
            />
          </div>

          {tab === "contacts" ? (
            <div className="space-y-3">
              <p className="text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                Exporta desde <strong>Google Contacts</strong> en CSV o desde{" "}
                <strong>iPhone / iCloud</strong> en vCard <code>.vcf</code>, y
                arrastra el archivo aquí para traerlos todos de una vez.
              </p>

              <FilePicker
                id="import-contacts-file"
                accept=".vcf,.vcard,.csv,text/vcard,text/csv"
                icon={<Upload className="h-5 w-5" />}
                title={contactsFile ? contactsFile.name : "Selecciona el archivo"}
                subtitle={
                  contactsFile
                    ? `${fileSizeLabel(contactsFile.size)} · toca para cambiarlo`
                    : ".vcf, .vcard o .csv · hasta 5 MB"
                }
                selected={Boolean(contactsFile)}
                onChange={handleContactsFile}
                onClear={
                  contactsFile
                    ? () => {
                        setContactsFile(null);
                        setParsed([]);
                        setContactsError(null);
                      }
                    : undefined
                }
                clearLabel="Quitar archivo"
              />

              {contactsError && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  {contactsError}
                </p>
              )}

              {parsed.length > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[12px] font-bold text-stone-700 dark:text-stone-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      {parsed.length}{" "}
                      {parsed.length === 1 ? "contacto detectado" : "contactos detectados"}
                    </p>
                    {remaining > 0 && (
                      <span className="text-[10px] font-semibold text-stone-400 dark:text-stone-500">
                        y {remaining} más
                      </span>
                    )}
                  </div>

                  <ul className="max-h-56 overflow-y-auto rounded-xl border border-stone-200/80 bg-white/60 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    {preview.map((contact, index) => {
                      const meta = [contact.phone, contact.email, contact.birthday]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <li
                          key={`${contact.name}-${index}`}
                          className="flex items-center gap-2 border-b border-stone-200/60 px-2.5 py-1.5 last:border-b-0 dark:border-white/[0.06]"
                        >
                          <Avatar
                            name={contact.name}
                            avatar={null}
                            circle={contact.circle ?? defaultCircle}
                            size="xs"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-semibold text-stone-800 dark:text-stone-100">
                              {contact.name}
                            </p>
                            {meta && (
                              <p className="truncate text-[10px] text-stone-500 dark:text-stone-400">
                                {meta}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                        Círculo por defecto
                      </span>
                      <select
                        value={defaultCircle}
                        onChange={(event) =>
                          setDefaultCircle(event.target.value as Circle)
                        }
                        className={cx(inputCls, "py-1.5 text-xs")}
                        aria-label="Círculo por defecto"
                      >
                        {CIRCLES.map((circle) => (
                          <option key={circle} value={circle}>
                            {circle}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex cursor-pointer items-start gap-2 self-end rounded-xl border border-stone-200 bg-white/70 px-2.5 py-2 dark:border-white/[0.08] dark:bg-white/[0.03]">
                      <input
                        type="checkbox"
                        checked={skipDuplicates}
                        onChange={(event) =>
                          setSkipDuplicates(event.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 text-indigo-600 focus:ring-indigo-400 dark:border-white/20 dark:bg-[#2A2723]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[11px] font-semibold text-stone-700 dark:text-stone-200">
                          Omitir duplicados
                        </span>
                        <span className="block text-[10px] leading-4 text-stone-500 dark:text-stone-400">
                          Compara por nombre, correo y teléfono.
                        </span>
                      </span>
                    </label>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] leading-4 text-stone-500 dark:text-stone-400">
                Restaura un respaldo <code>.json</code> generado desde esta app
                (menú de respaldos). Puedes combinarlo con lo que ya tienes o
                reemplazar todo.
              </p>

              <FilePicker
                id="import-backup-file"
                accept=".json,application/json"
                icon={<Database className="h-5 w-5" />}
                title={backupFile ? backupFile.name : "Selecciona el respaldo"}
                subtitle={
                  backupFile
                    ? `${fileSizeLabel(backupFile.size)} · toca para cambiarlo`
                    : ".json · hasta 5 MB"
                }
                selected={Boolean(backupFile)}
                onChange={handleBackupFile}
                onClear={
                  backupFile
                    ? () => {
                        setBackupFile(null);
                        setBundle(null);
                        setBackupError(null);
                      }
                    : undefined
                }
                clearLabel="Quitar archivo"
              />

              {backupError && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  {backupError}
                </p>
              )}

              {backupCounts && (
                <>
                  <div className="rounded-xl border border-stone-200/80 bg-white/60 p-3 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <p className="flex items-center gap-1.5 text-[12px] font-bold text-stone-700 dark:text-stone-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Respaldo válido
                    </p>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                      <BackupStat label="Contactos" value={backupCounts.contacts} />
                      <BackupStat label="Tareas" value={backupCounts.tasks} />
                      <BackupStat
                        label="Suscripciones"
                        value={backupCounts.subscriptions}
                      />
                      <BackupStat label="Deudas" value={backupCounts.debts} />
                      <BackupStat
                        label="Relaciones"
                        value={backupCounts.relationships}
                      />
                      <BackupStat
                        label="Charlas"
                        value={backupCounts.interactions}
                      />
                    </dl>
                  </div>

                  <div>
                    <p className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                      Modo de restauración
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ModeCard
                        active={mode === "merge"}
                        onClick={() => setMode("merge")}
                        title="Combinar sin borrar"
                        description="Agrega lo que falte y respeta tus datos actuales."
                        badge="Recomendado"
                      />
                      <ModeCard
                        active={mode === "replace"}
                        onClick={() => setMode("replace")}
                        title="Reemplazar todo"
                        description="Borra los datos actuales y deja exactamente el respaldo."
                        danger
                      />
                    </div>
                  </div>

                  {mode === "replace" && (
                    <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium leading-4 text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      Se eliminarán contactos, tareas, finanzas y relaciones
                      actuales antes de restaurar. Tu contraseña, 2FA y sesión
                      no se tocan.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </Modal>

      {confirmReplace && (
        <ConfirmDialog
          title="Reemplazar todos los datos"
          confirmLabel="Reemplazar todo"
          description={
            <>
              Se borrarán los datos actuales y se restaurará el respaldo
              seleccionado ({backupCounts?.contacts ?? 0} contactos). Esta acción
              no se puede deshacer.
            </>
          }
          onClose={() => setConfirmReplace(false)}
          onConfirm={handleReplaceConfirmed}
        />
      )}
    </>
  );
}

/* ---------- Piezas ---------- */

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cx(
        "flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold transition active:scale-[0.99]",
        active
          ? "bg-white text-stone-900 shadow-sm dark:bg-[#2A2723] dark:text-[#F5F2ED]"
          : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

function FilePicker({
  id,
  accept,
  icon,
  title,
  subtitle,
  selected,
  onChange,
  onClear,
  clearLabel,
}: {
  id: string;
  accept: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  selected: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onClear?: () => void;
  clearLabel?: string;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type="file"
        accept={accept}
        onChange={onChange}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className={cx(
          "flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed px-3 py-3 transition peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300",
          selected
            ? "border-indigo-300 bg-indigo-50/60 dark:border-indigo-400/40 dark:bg-indigo-500/[0.08]"
            : "border-stone-300 bg-stone-50/60 hover:border-indigo-300 hover:bg-white dark:border-white/[0.12] dark:bg-white/[0.03] dark:hover:border-indigo-400/40 dark:hover:bg-white/[0.05]"
        )}
      >
        <span
          className={cx(
            "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
            selected
              ? "bg-white text-indigo-600 shadow-sm dark:bg-[#2A2723] dark:text-indigo-300"
              : "bg-white text-stone-400 shadow-sm dark:bg-[#2A2723] dark:text-stone-400"
          )}
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-bold text-stone-800 dark:text-stone-100">
            {title}
          </span>
          <span className="block truncate text-[10px] text-stone-500 dark:text-stone-400">
            {subtitle}
          </span>
        </span>
      </label>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel ?? "Quitar archivo"}
          title={clearLabel ?? "Quitar archivo"}
          className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/[0.08] dark:hover:text-stone-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function BackupStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-stone-50 px-1 py-1.5 dark:bg-white/[0.05]">
      <dt className="truncate text-[10px] font-semibold text-stone-500 dark:text-stone-400">
        {label}
      </dt>
      <dd className="text-[13px] font-bold tabular-nums text-stone-800 dark:text-stone-100">
        {value}
      </dd>
    </div>
  );
}

function ModeCard({
  active,
  onClick,
  title,
  description,
  badge,
  danger,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
  badge?: string;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "flex flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99]",
        active
          ? danger
            ? "border-rose-300 bg-rose-50/70 ring-2 ring-rose-200 dark:border-rose-400/50 dark:bg-rose-500/10 dark:ring-rose-400/30"
            : "border-indigo-300 bg-indigo-50/70 ring-2 ring-indigo-200 dark:border-indigo-400/50 dark:bg-indigo-500/10 dark:ring-indigo-400/30"
          : "border-stone-200 bg-white hover:bg-stone-50 dark:border-white/[0.08] dark:bg-[#2A2723]/60 dark:hover:bg-[#34302B]"
      )}
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <span
          className={cx(
            "text-[12px] font-bold",
            danger
              ? "text-rose-700 dark:text-rose-300"
              : "text-stone-800 dark:text-stone-100"
          )}
        >
          {title}
        </span>
        {badge && (
          <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
            {badge}
          </span>
        )}
      </span>
      <span className="text-[10px] leading-4 text-stone-500 dark:text-stone-400">
        {description}
      </span>
    </button>
  );
}
