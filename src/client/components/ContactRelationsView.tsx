import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeftRight,
  GitFork,
  Info,
  List,
  Loader2,
  Plus,
  Users,
} from "lucide-react";
import type { Contact, ContactDetail, Relationship } from "../../shared/types";
import { api } from "../lib/api";
import {
  RELATION_TYPES,
  groupRelationshipsForTree,
  type EnrichedRelation,
  type RelationshipTreeGroups,
} from "../lib/relationships";
import { btnPrimary, btnSecondary, cardCls, cx, inputCls } from "../lib/ui";
import { Avatar, DeleteButton, EmptyState, Field } from "./primitives";
import { Modal } from "./Modal";
import { ContactPicker } from "./ContactPicker";
import { useToast } from "../lib/toast";

/* ---------- Props ---------- */

export interface ContactRelationsViewProps {
  contact: ContactDetail;
  onRefresh: () => void;
  onOpenContact: (id: string) => void;
}

type ViewMode = "tree" | "list";

const QUICK_TYPES = [
  "Madre",
  "Padre",
  "Hijo/a",
  "Hermano/a",
  "Pareja",
  "Amigo/a",
  "Colega",
] as const;

const TONE_BADGE: Record<"family" | "partner" | "other", string> = {
  family:
    "bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25",
  partner:
    "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25",
  other:
    "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25",
};

const TONE_DOT: Record<"family" | "partner" | "other", string> = {
  family: "#6366f1",
  partner: "#10b981",
  other: "#d97706",
};

const CONNECTOR_COLOR = {
  indigo: "#6366f1",
  emerald: "#10b981",
} as const;

const LEVEL_LABEL =
  "mx-auto w-fit rounded-full bg-stone-50/95 px-2.5 py-0.5 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400 ring-1 ring-stone-200/50 dark:bg-[#191715] dark:text-stone-500 dark:ring-white/[0.06]";

const DASHED_CARD =
  "flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-300 bg-white/60 px-3 py-3 text-[11px] font-semibold text-stone-500 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 active:scale-[0.99] dark:border-white/[0.14] dark:bg-white/[0.03] dark:text-stone-400 dark:hover:border-indigo-400/40 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300 sm:w-[248px]";

/* ---------- Vista ---------- */

export function ContactRelationsView({
  contact,
  onRefresh,
  onOpenContact,
}: ContactRelationsViewProps) {
  const [view, setView] = useState<ViewMode>("tree");
  const [modalOpen, setModalOpen] = useState(false);
  const [allContacts, setAllContacts] = useState<Contact[] | null>(null);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [otherId, setOtherId] = useState("");
  const [relationType, setRelationType] = useState("");
  const [notes, setNotes] = useState("");
  const [inverted, setInverted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const toast = useToast();

  const groups = useMemo(
    () =>
      groupRelationshipsForTree<Relationship>(
        contact.id,
        contact.name,
        contact.relationships
      ),
    [contact.id, contact.name, contact.relationships]
  );
  const total = groups.all.length;

  useEffect(() => {
    let cancelled = false;
    api
      .getContacts()
      .then((result) => {
        if (!cancelled) setAllContacts(result.contacts);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setContactsError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar la lista de contactos"
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const options = useMemo(
    () => (allContacts ?? []).filter((option) => option.id !== contact.id),
    [allContacts, contact.id]
  );
  const selected = options.find((option) => option.id === otherId) ?? null;
  const preview =
    selected && relationType.trim()
      ? inverted
        ? { source: selected.name, target: contact.name }
        : { source: contact.name, target: selected.name }
      : null;

  const openModal = useCallback(
    (preset?: { type?: string; inverted?: boolean }) => {
      setOtherId("");
      setRelationType(preset?.type ?? "");
      setInverted(preset?.inverted ?? false);
      setNotes("");
      setFormError(null);
      setModalOpen(true);
    },
    []
  );

  async function addRelationship(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!otherId || !relationType.trim()) {
      setFormError("Elige a la persona y escribe el tipo de relación.");
      return;
    }
    setSaving(true);
    try {
      await api.addRelationship({
        contact_a_id: inverted ? otherId : contact.id,
        contact_b_id: inverted ? contact.id : otherId,
        relation_type: relationType.trim(),
        notes: notes.trim() || null,
      });
      toast.success("Relación creada");
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No se pudo crear la relación"
      );
    } finally {
      setSaving(false);
    }
  }

  async function swapDirection(relationshipId: string) {
    setSwappingId(relationshipId);
    try {
      await api.updateRelationship(relationshipId, { swap_direction: true });
      toast.success("Dirección invertida");
      onRefresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No se pudo invertir la dirección de la relación"
      );
    } finally {
      setSwappingId(null);
    }
  }

  async function deleteRelationship(relationshipId: string) {
    try {
      await api.deleteRelationship(relationshipId);
      toast.success("Relación eliminada");
      onRefresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo eliminar la relación"
      );
    }
  }

  const cardHandlers = {
    contactId: contact.id,
    onOpenContact,
    onSwap: swapDirection,
    swappingId,
    onDelete: deleteRelationship,
    tone: "tree" as const,
  };

  const listHandlers = { ...cardHandlers, tone: "list" as const };

  return (
    <div className="space-y-3">
      {/* Cabecera */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
            Árbol genealógico
          </h2>
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-500 dark:bg-white/[0.07] dark:text-stone-400">
            {total === 0
              ? "Sin vínculos"
              : `${total} ${total === 1 ? "vinculada" : "vinculadas"}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Vista de relaciones"
            className="inline-flex items-center gap-0.5 rounded-xl border border-stone-200/80 bg-white p-0.5 shadow-sm dark:border-white/[0.08] dark:bg-[#211F1C] dark:shadow-none"
          >
            <ViewButton
              active={view === "tree"}
              onClick={() => setView("tree")}
              icon={GitFork}
              label="Árbol"
            />
            <ViewButton
              active={view === "list"}
              onClick={() => setView("list")}
              icon={List}
              label="Lista"
            />
          </div>
          <button
            type="button"
            onClick={() => openModal()}
            className={cx(btnPrimary, "text-xs sm:text-sm")}
          >
            <Plus className="h-4 w-4" />
            Nueva relación
          </button>
        </div>
      </div>

      {view === "tree" ? (
        <FamilyTree
          contact={contact}
          groups={groups}
          handlers={cardHandlers}
          onAddAscendant={() => openModal({ type: "Padre/Madre", inverted: true })}
          onAddPeer={() => openModal({ type: "Pareja", inverted: false })}
          onAddDescendant={() => openModal({ type: "Hijo/a", inverted: true })}
        />
      ) : (
        <RelationsList
          groups={groups}
          handlers={listHandlers}
          onAdd={() => openModal()}
        />
      )}

      {modalOpen && (
        <Modal
          title="Nueva relación"
          subtitle={`Vincula a ${contact.name} con otra persona`}
          onClose={() => {
            if (!saving) setModalOpen(false);
          }}
          onSubmit={addRelationship}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className={btnSecondary}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || options.length === 0}
                className={btnPrimary}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Crear relación
              </button>
            </div>
          }
        >
          <div className="space-y-3.5">
            <Field label="Persona vinculada">
              <ContactPicker
                contacts={options}
                value={otherId}
                onChange={setOtherId}
                loading={allContacts === null}
                emptyLabel="Elige un contacto"
                ariaLabel="Persona vinculada"
              />
            </Field>

            <Field label="Tipo de relación" hint="Se lee: «A es <tipo> de B».">
              <input
                value={relationType}
                onChange={(event) => setRelationType(event.target.value)}
                className={inputCls}
                placeholder="Ej. Hermana, Colega, Amiga"
                list="relation-types-view"
              />
              <datalist id="relation-types-view">
                {RELATION_TYPES.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_TYPES.map((type) => {
                  const active =
                    relationType.trim().toLowerCase() === type.toLowerCase();
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRelationType(type)}
                      className={cx(
                        "rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition",
                        active
                          ? "bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500 dark:ring-indigo-500"
                          : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50 dark:bg-[#2A2723] dark:text-stone-300 dark:ring-white/[0.08] dark:hover:bg-[#34302B]"
                      )}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Notas">
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className={inputCls}
                placeholder="Contexto opcional"
              />
            </Field>

            {preview && (
              <div className="rounded-2xl border border-violet-200/70 bg-violet-50/70 p-3 dark:border-violet-400/25 dark:bg-violet-500/10">
                <p className="text-[10px] font-bold uppercase tracking-wider text-violet-500 dark:text-violet-300">
                  Vista previa
                </p>
                <p className="mt-1 text-sm font-semibold leading-6 text-violet-900 dark:text-violet-100">
                  <span className="rounded bg-white/70 px-1 py-0.5 dark:bg-white/10">
                    {preview.source}
                  </span>
                  {" es "}
                  <span className="rounded bg-white/70 px-1 py-0.5 dark:bg-white/10">
                    {relationType.trim()}
                  </span>
                  {" de "}
                  <span className="rounded bg-white/70 px-1 py-0.5 dark:bg-white/10">
                    {preview.target}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setInverted((value) => !value)}
                  aria-pressed={inverted}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[11px] font-semibold text-violet-700 shadow-sm transition hover:bg-violet-50 active:scale-[0.98] dark:border-violet-400/25 dark:bg-[#2A2723] dark:text-violet-300 dark:shadow-none dark:hover:bg-violet-500/15"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Invertir dirección
                </button>
              </div>
            )}

            {(formError || contactsError) && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {formError ?? contactsError}
              </p>
            )}
            {allContacts !== null && options.length === 0 && (
              <p className="text-[11px] text-stone-400 dark:text-stone-500">
                Necesitas al menos otra persona en el directorio.
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Selector de vista ---------- */

function ViewButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof GitFork;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[11px] font-semibold transition sm:text-xs",
        active
          ? "bg-indigo-600 text-white shadow-sm dark:bg-indigo-500"
          : "text-stone-500 hover:bg-stone-50 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-stone-100"
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

/* ---------- Árbol ---------- */

interface CardHandlers {
  contactId: string;
  tone: "tree" | "list";
  onOpenContact: (id: string) => void;
  onSwap: (relationshipId: string) => void;
  onDelete: (relationshipId: string) => void;
  swappingId: string | null;
}

function FamilyTree({
  contact,
  groups,
  handlers,
  onAddAscendant,
  onAddPeer,
  onAddDescendant,
}: {
  contact: ContactDetail;
  groups: RelationshipTreeGroups<Relationship>;
  handlers: CardHandlers;
  onAddAscendant: () => void;
  onAddPeer: () => void;
  onAddDescendant: () => void;
}) {
  const treeRef = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<DrawnConnector[]>([]);

  const specs = useMemo(() => buildConnectorSpecs(groups), [groups]);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const container = treeRef.current;
    if (!container) return;
    let frame = 0;

    const measure = () => {
      const nodes = new Map<string, DOMRect>();
      const box = container.getBoundingClientRect();
      container.querySelectorAll<HTMLElement>("[data-conn]").forEach((node) => {
        const key = node.dataset.conn;
        if (key) nodes.set(key, node.getBoundingClientRect());
      });
      const next: DrawnConnector[] = [];
      for (const spec of specs) {
        const from = nodes.get(spec.from);
        const to = nodes.get(spec.to);
        if (!from || !to || from.width === 0 || to.width === 0) continue;
        next.push({ ...spec, d: connectorPath(from, to, box, spec.kind) });
      }
      setConnectors((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next
      );
    };

    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };

    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(container);
    container.querySelectorAll("[data-conn]").forEach((node) => {
      observer.observe(node);
    });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [specs]);

  const noFamilyYet =
    groups.ascendants.length === 0 &&
    groups.peers.length === 0 &&
    groups.descendants.length === 0;

  return (
    <div
      ref={treeRef}
      className="isolate relative overflow-hidden rounded-3xl border border-stone-200/80 bg-stone-50/80 p-3 sm:p-5 dark:border-white/[0.08] dark:bg-[#191715]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(120,113,108,0.18)_1px,transparent_0)] [background-size:18px_18px] dark:opacity-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.07)_1px,transparent_0)] [background-size:18px_18px] dark:block"
      />

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
      >
        {connectors.map((connector, index) => (
          <path
            key={`${connector.from}-${connector.to}-${index}`}
            d={connector.d}
            fill="none"
            stroke={CONNECTOR_COLOR[connector.tone]}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={connector.dashed ? "5 5" : undefined}
            opacity={connector.dashed ? 0.5 : 0.65}
          />
        ))}
      </svg>

      <div className="relative z-[2] flex flex-col items-center gap-6">
        {/* Nivel 1: ascendientes */}
        <div className="w-full">
          <p className={LEVEL_LABEL}>Ascendientes</p>
          <div className="mt-2 flex flex-wrap items-stretch justify-center gap-3 sm:gap-4">
            {groups.ascendants.length === 0 ? (
              <button
                type="button"
                data-conn="asc-placeholder"
                onClick={onAddAscendant}
                className={DASHED_CARD}
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir padre / madre
              </button>
            ) : (
              groups.ascendants.map((item) => (
                <RelationCard
                  key={item.relationship.id}
                  item={item}
                  handlers={handlers}
                  connKey={`asc-${item.relationship.id}`}
                />
              ))
            )}
          </div>
        </div>

        {/* Nivel 2: perfil actual + pareja/hermanos */}
        <div className="grid w-full grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-4">
          <div className="hidden sm:block" aria-hidden="true" />
          <div
            data-conn="current"
            className="relative mx-auto w-full max-w-[280px] rounded-3xl border-2 border-indigo-200/90 bg-white p-3.5 shadow-[0_0_0_6px_rgba(99,102,241,0.06),0_10px_26px_-18px_rgba(68,44,20,0.5)] dark:border-indigo-400/30 dark:bg-[#23201D] dark:shadow-[0_0_0_6px_rgba(99,102,241,0.08)]"
          >
            <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-white dark:bg-indigo-500">
              Perfil actual
            </span>
            <div className="flex items-center gap-3">
              <Avatar
                name={contact.name}
                avatar={contact.avatar}
                circle={contact.circle}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-stone-900 dark:text-[#F5F2ED]">
                  {contact.name}
                </p>
                {contact.nickname?.trim() && (
                  <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                    «{contact.nickname.trim()}»
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-start">
            {groups.peers.length === 0 ? (
              <button
                type="button"
                data-conn="peer-placeholder"
                onClick={onAddPeer}
                className={DASHED_CARD}
              >
                <Plus className="h-3.5 w-3.5" />
                Pareja / Hermano(a)
              </button>
            ) : (
              groups.peers.map((item) => (
                <RelationCard
                  key={item.relationship.id}
                  item={item}
                  handlers={handlers}
                  connKey={`peer-${item.relationship.id}`}
                />
              ))
            )}
          </div>
        </div>

        {/* Nivel 3: descendientes */}
        {(groups.descendants.length > 0 || noFamilyYet) && (
          <div className="w-full">
            <p className={LEVEL_LABEL}>Descendientes</p>
            <div className="mt-2 flex flex-wrap items-stretch justify-center gap-3 sm:gap-4">
              {groups.descendants.length === 0 ? (
                <button
                  type="button"
                  data-conn="desc-placeholder"
                  onClick={onAddDescendant}
                  className={DASHED_CARD}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir hijo/a
                </button>
              ) : (
                groups.descendants.map((item) => (
                  <RelationCard
                    key={item.relationship.id}
                    item={item}
                    handlers={handlers}
                    connKey={`desc-${item.relationship.id}`}
                  />
                ))
              )}
            </div>
          </div>
        )}

        {/* Otros vínculos */}
        {groups.others.length > 0 && (
          <div className="w-full border-t border-dashed border-stone-300/80 pt-4 dark:border-white/[0.12]">
            <p className="text-center text-[10px] font-bold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400/90">
              Otros vínculos (amistades y colegas)
            </p>
            <div className="mt-2 flex flex-wrap items-stretch justify-center gap-3 sm:gap-4">
              {groups.others.map((item) => (
                <RelationCard
                  key={item.relationship.id}
                  item={item}
                  handlers={handlers}
                  connKey={`other-${item.relationship.id}`}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Barra inferior del lienzo */}
      <div className="relative z-[2] mt-5 flex flex-col gap-2 rounded-2xl border border-stone-200/70 bg-white/75 px-3 py-2.5 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08] dark:bg-[#23201D]/80">
        <p className="flex items-start gap-1.5 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
          <span>
            Pasa el cursor sobre cualquier tarjeta para{" "}
            <strong className="font-semibold text-stone-700 dark:text-stone-200">
              Invertir
            </strong>{" "}
            el rol o{" "}
            <strong className="font-semibold text-stone-700 dark:text-stone-200">
              Eliminar
            </strong>
            . Haz clic para abrir su ficha.
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-stone-500 dark:text-stone-400">
          <LegendDot color={TONE_DOT.family} label="Familia directa" />
          <LegendDot color={TONE_DOT.partner} label="Pareja" />
          <LegendDot color={TONE_DOT.other} label="Otros" />
        </div>
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}

/* ---------- Tarjeta de persona ---------- */

function RelationCard({
  item,
  handlers,
  connKey,
}: {
  item: EnrichedRelation<Relationship>;
  handlers: CardHandlers;
  connKey: string;
}) {
  const other = item.relationship.other_contact;
  const swapping = handlers.swappingId === item.relationship.id;
  const role = item.described.roleOfOther;

  return (
    <div
      data-conn={connKey}
      className="group relative w-full sm:w-[248px]"
    >
      <button
        type="button"
        onClick={() => {
          if (other) handlers.onOpenContact(other.id);
        }}
        aria-label={`Abrir ficha de ${other?.name ?? "la persona vinculada"}`}
        className={cx(
          "flex h-full w-full items-start gap-2.5 rounded-2xl border border-stone-200/80 bg-white p-3 text-left shadow-[0_1px_2px_rgba(68,44,20,0.04),0_8px_20px_-14px_rgba(68,44,20,0.35)] transition",
          "hover:-translate-y-0.5 hover:border-indigo-200/90 hover:shadow-[0_2px_4px_rgba(68,44,20,0.05),0_14px_26px_-16px_rgba(68,44,20,0.4)] active:translate-y-0",
          "dark:border-white/[0.08] dark:bg-[#23201D] dark:shadow-none dark:hover:border-white/[0.16]"
        )}
      >
        {other ? (
          <Avatar
            name={other.name}
            avatar={other.avatar}
            circle={other.circle}
            size="md"
          />
        ) : (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-stone-100 text-stone-400 dark:bg-white/[0.06] dark:text-stone-500">
            <Users className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            <p className="max-w-full truncate text-[13px] font-bold leading-tight text-stone-900 dark:text-[#F5F2ED]">
              {other?.name ?? "Alguien"}
            </p>
            <span
              className={cx(
                "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1 ring-inset",
                TONE_BADGE[item.classification.tone]
              )}
            >
              {role}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-stone-500 dark:text-stone-400">
            {item.described.sentence}
          </p>
          {item.relationship.notes && (
            <p className="mt-1 truncate text-[10px] italic text-stone-400 dark:text-stone-500">
              {item.relationship.notes}
            </p>
          )}
        </div>
      </button>

      <div
        onClick={(event) => event.stopPropagation()}
        className="absolute right-1 top-1 flex items-center gap-0.5 transition focus-within:opacity-100 group-hover:opacity-100 sm:opacity-0"
      >
        {item.described.directed && (
          <button
            type="button"
            title="Invertir dirección"
            aria-label={`Invertir dirección de ${other?.name ?? "la relación"}`}
            disabled={swapping}
            onClick={(event) => {
              event.stopPropagation();
              handlers.onSwap(item.relationship.id);
            }}
            className="grid h-7 w-7 place-items-center rounded-lg bg-white/90 text-indigo-600 shadow-sm ring-1 ring-stone-200/70 transition hover:bg-indigo-50 disabled:opacity-50 dark:bg-[#2A2723]/90 dark:text-indigo-300 dark:ring-white/[0.08] dark:hover:bg-indigo-500/20"
          >
            {swapping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowLeftRight className="h-3.5 w-3.5" />
            )}
          </button>
        )}
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/90 shadow-sm ring-1 ring-stone-200/70 dark:bg-[#2A2723]/90 dark:ring-white/[0.08]">
          <DeleteButton
            label={`Eliminar relación con ${other?.name ?? "esta persona"}`}
            onDelete={() => handlers.onDelete(item.relationship.id)}
          />
        </span>
      </div>
    </div>
  );
}

/* ---------- Lista ---------- */

function RelationsList({
  groups,
  handlers,
  onAdd,
}: {
  groups: RelationshipTreeGroups<Relationship>;
  handlers: CardHandlers;
  onAdd: () => void;
}) {
  if (groups.all.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Sin relaciones todavía"
        description="Vincula a esta persona con otras para no perder el contexto."
        action={
          <button type="button" onClick={onAdd} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            Crear la primera relación
          </button>
        }
      />
    );
  }

  return (
    <div className={cx(cardCls, "divide-y divide-stone-100 overflow-hidden dark:divide-white/[0.06]")}>
      {groups.all.map((item) => {
        const other = item.relationship.other_contact;
        const swapping = handlers.swappingId === item.relationship.id;
        return (
          <div
            key={item.relationship.id}
            className="flex items-start gap-2 px-3 py-2.5 transition hover:bg-stone-50/70 sm:items-center dark:hover:bg-white/[0.03]"
          >
            <button
              type="button"
              onClick={() => {
                if (other) handlers.onOpenContact(other.id);
              }}
              aria-label={`Abrir ficha de ${other?.name ?? "la persona vinculada"}`}
              className="flex min-w-0 flex-1 items-start gap-3 text-left sm:items-center"
            >
              {other ? (
                <Avatar
                  name={other.name}
                  avatar={other.avatar}
                  circle={other.circle}
                  size="md"
                />
              ) : (
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-stone-100 text-stone-400 dark:bg-white/[0.06] dark:text-stone-500">
                  <Users className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-stone-900 dark:text-[#F5F2ED]">
                    {other?.name ?? "Alguien"}
                  </p>
                  <span
                    className={cx(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1 ring-inset",
                      TONE_BADGE[item.classification.tone]
                    )}
                  >
                    {item.described.roleOfOther}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-stone-500 dark:text-stone-400">
                  {item.described.sentence}
                </p>
                {item.relationship.notes && (
                  <p className="mt-0.5 truncate text-[10px] italic text-stone-400 dark:text-stone-500">
                    {item.relationship.notes}
                  </p>
                )}
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-0.5 pt-1 sm:pt-0">
              {item.described.directed && (
                <button
                  type="button"
                  title="Invertir dirección"
                  aria-label={`Invertir dirección de ${other?.name ?? "la relación"}`}
                  disabled={swapping}
                  onClick={() => handlers.onSwap(item.relationship.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                >
                  {swapping ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Invertir</span>
                </button>
              )}
              <DeleteButton
                label={`Eliminar relación con ${other?.name ?? "esta persona"}`}
                onDelete={() => handlers.onDelete(item.relationship.id)}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Conectores ---------- */

interface ConnectorSpec {
  from: string;
  to: string;
  kind: "ascendant" | "peer" | "descendant";
  tone: "indigo" | "emerald";
  dashed: boolean;
}

interface DrawnConnector extends ConnectorSpec {
  d: string;
}

function buildConnectorSpecs(
  groups: RelationshipTreeGroups<Relationship>
): ConnectorSpec[] {
  const specs: ConnectorSpec[] = [];

  for (const item of groups.ascendants) {
    specs.push({
      from: `asc-${item.relationship.id}`,
      to: "current",
      kind: "ascendant",
      tone: "indigo",
      dashed: false,
    });
  }
  if (groups.ascendants.length === 0) {
    specs.push({
      from: "asc-placeholder",
      to: "current",
      kind: "ascendant",
      tone: "indigo",
      dashed: true,
    });
  }

  for (const item of groups.peers) {
    specs.push({
      from: "current",
      to: `peer-${item.relationship.id}`,
      kind: "peer",
      tone: item.classification.tone === "partner" ? "emerald" : "indigo",
      dashed: false,
    });
  }
  if (groups.peers.length === 0) {
    specs.push({
      from: "current",
      to: "peer-placeholder",
      kind: "peer",
      tone: "indigo",
      dashed: true,
    });
  }

  for (const item of groups.descendants) {
    specs.push({
      from: "current",
      to: `desc-${item.relationship.id}`,
      kind: "descendant",
      tone: "indigo",
      dashed: false,
    });
  }
  if (
    groups.descendants.length === 0 &&
    groups.ascendants.length === 0 &&
    groups.peers.length === 0
  ) {
    specs.push({
      from: "current",
      to: "desc-placeholder",
      kind: "descendant",
      tone: "indigo",
      dashed: true,
    });
  }

  return specs;
}

function connectorPath(
  from: DOMRect,
  to: DOMRect,
  box: DOMRect,
  kind: ConnectorSpec["kind"]
): string {
  const horizontal = kind === "peer" && to.left >= from.right - 8;

  if (horizontal) {
    const x1 = from.right - box.left;
    const center = from.top - box.top + from.height / 2;
    const y1 = Math.min(
      Math.max(center, from.top - box.top + 14),
      from.bottom - box.top - 14
    );
    const x2 = to.left - box.left;
    const y2 = to.top - box.top + to.height / 2;
    const dx = Math.min(Math.max(24, (x2 - x1) * 0.55), 140);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

  const downward = to.top >= from.top;
  const x1 = from.left - box.left + from.width / 2;
  const y1 = (downward ? from.bottom : from.top) - box.top;
  const x2 = to.left - box.left + to.width / 2;
  const y2 = (downward ? to.top : to.bottom) - box.top;
  const dy = Math.max(18, Math.abs(y2 - y1) * 0.55);
  const c1 = downward ? y1 + dy : y1 - dy;
  const c2 = downward ? y2 - dy : y2 + dy;
  return `M ${x1} ${y1} C ${x1} ${c1}, ${x2} ${c2}, ${x2} ${y2}`;
}
