import type {
  AuthStatus,
  CaptureApplyResult,
  CaptureProposal,
  Circle,
  Contact,
  ContactDetail,
  DashboardData,
  Debt,
  DebtDirection,
  DebtStatus,
  FinanceCategory,
  FinanceMonthData,
  FinanceTransaction,
  FinanceTransactionType,
  Gift,
  GiftDirection,
  GiftStage,
  GiftStatus,
  GraphData,
  Habit,
  HabitArea,
  HabitColor,
  HabitKind,
  HabitLog,
  HabitsTodaySummary,
  Interaction,
  PasskeyItem,
  PasskeyLoginOptions,
  PasskeyRegisterOptions,
  Preference,
  Relationship,
  SavingsGoal,
  SavingsGoalEntry,
  SavingsGoalStatus,
  SecurityStatus,
  Subscription,
  SubscriptionCycle,
  SubscriptionStatus,
  Tag,
  Task,
  TaskArea,
  TaskMonster,
  TaskPriority,
  TaskStatus,
  TaskSubtask,
} from "../../shared/types";

const DEFAULT_API_TIMEOUT_MS = 20_000;

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
}

async function request<T>(
  url: string,
  init?: ApiRequestOptions
): Promise<T> {
  const { timeoutMs = DEFAULT_API_TIMEOUT_MS, signal: externalSignal, ...rest } =
    init ?? {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(rest.headers ?? {}) },
      ...rest,
      signal: controller.signal,
    });
  } catch (err) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new Error("Sin conexión a internet. Comprueba tu red e inténtalo de nuevo.");
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      if (externalSignal?.aborted) throw err;
      throw new Error("La solicitud tardó demasiado. Inténtalo de nuevo.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith("/api/auth/")) {
    window.dispatchEvent(new CustomEvent("crm:unauthorized"));
  }
  if (!res.ok) {
    throw new Error(
      typeof data?.error === "string" ? data.error : `Error HTTP ${res.status}`
    );
  }
  return data as T;
}

export interface ContactPayload {
  name: string;
  nickname?: string | null;
  avatar?: string | null;
  circle: Circle;
  birthday?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  how_we_met?: string | null;
  ideal_contact_frequency_days?: number | null;
  last_contact_at?: string | null;
  notes?: string | null;
  tags?: string[];
}

export const api = {
  getDashboard: () => request<DashboardData>("/api/dashboard"),
  getMe: () =>
    request<{
      contact: Contact | null;
      open_tasks_count: number;
      habits_today?: HabitsTodaySummary;
    }>("/api/me"),
  setContactMe: (id: string, is_me: boolean) =>
    request<{ contact: Contact }>(`/api/contacts/${id}/me`, {
      method: "POST",
      body: JSON.stringify({ is_me }),
    }),
  getTags: () => request<{ tags: Tag[] }>("/api/tags"),
  getContacts: (params?: { q?: string; circle?: string; tag?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.circle) sp.set("circle", params.circle);
    if (params?.tag) sp.set("tag", params.tag);
    const qs = sp.toString();
    return request<{ contacts: Contact[] }>(`/api/contacts${qs ? `?${qs}` : ""}`);
  },
  getContact: (id: string) =>
    request<{ contact: ContactDetail }>(`/api/contacts/${id}`),
  createContact: (payload: ContactPayload) =>
    request<{ contact: Contact }>("/api/contacts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateContact: (id: string, payload: Partial<ContactPayload>) =>
    request<{ contact: Contact }>(`/api/contacts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteContact: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/contacts/${id}`, {
      method: "DELETE",
    }),
  addPreference: (
    contactId: string,
    payload: { category: string; value: string; notes?: string | null }
  ) =>
    request<{ preference: Preference }>(
      `/api/contacts/${contactId}/preferences`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  updatePreference: (
    id: string,
    payload: Partial<{
      category: string;
      value: string;
      notes: string | null;
    }>
  ) =>
    request<{ preference: Preference }>(`/api/preferences/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deletePreference: (id: string) =>
    request<{ deleted: boolean }>(`/api/preferences/${id}`, {
      method: "DELETE",
    }),
  addGift: (
    contactId: string,
    payload: {
      direction: GiftDirection;
      item: string;
      occasion?: string | null;
      date?: string | null;
      status?: GiftStatus;
      stage?: GiftStage | null;
      price?: number | null;
      notes?: string | null;
      store_name?: string | null;
      store_url?: string | null;
      reaction_rating?: number | null;
      reaction_note?: string | null;
    }
  ) =>
    request<{ gift: Gift }>(`/api/contacts/${contactId}/gifts`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateGift: (
    id: string,
    payload: Partial<{
      contact_id: string;
      direction: GiftDirection;
      item: string;
      occasion: string | null;
      date: string | null;
      status: GiftStatus;
      stage: GiftStage | null;
      price: number | null;
      notes: string | null;
      store_name: string | null;
      store_url: string | null;
      reaction_rating: number | null;
      reaction_note: string | null;
    }>
  ) =>
    request<{ gift: Gift }>(`/api/gifts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteGift: (id: string) =>
    request<{ deleted: boolean }>(`/api/gifts/${id}`, { method: "DELETE" }),
  addInteraction: (
    contactId: string,
    payload: {
      date?: string;
      channel?: string | null;
      summary: string;
      pending_topics?: string | null;
      speaker?: "me" | "contact";
      pending_done?: boolean;
    }
  ) =>
    request<{ interaction: Interaction }>(
      `/api/contacts/${contactId}/interactions`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  updateInteraction: (
    id: string,
    payload: Partial<{
      date: string;
      channel: string | null;
      summary: string;
      pending_topics: string | null;
      speaker: "me" | "contact";
      pending_done: boolean;
    }>
  ) =>
    request<{ interaction: Interaction }>(`/api/interactions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteInteraction: (id: string) =>
    request<{ deleted: boolean }>(`/api/interactions/${id}`, {
      method: "DELETE",
    }),
  addRelationship: (payload: {
    contact_a_id: string;
    contact_b_id: string;
    relation_type: string;
    notes?: string | null;
  }) =>
    request<{ relationship: Relationship }>("/api/relationships", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRelationship: (
    id: string,
    payload: {
      relation_type?: string;
      notes?: string | null;
      swap_direction?: boolean;
    }
  ) =>
    request<{ relationship: Relationship }>(`/api/relationships/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteRelationship: (id: string) =>
    request<{ deleted: boolean }>(`/api/relationships/${id}`, {
      method: "DELETE",
    }),
  getGraph: () => request<GraphData>("/api/graph"),
  exportJsonUrl: "/api/export/json",
  exportMarkdownUrl: "/api/export/markdown",
  getAuthStatus: () => request<AuthStatus>("/api/auth/status"),
  login: (
    password: string,
    options?: { totp_code?: string; recovery_code?: string }
  ) =>
    request<{
      authenticated: boolean;
      auth_enabled: boolean;
      requires_totp?: boolean;
    }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        password,
        ...(options?.totp_code ? { totp_code: options.totp_code } : {}),
        ...(options?.recovery_code
          ? { recovery_code: options.recovery_code }
          : {}),
      }),
    }),
  logout: () =>
    request<{ authenticated: boolean }>("/api/auth/logout", {
      method: "POST",
    }),
  logoutAll: () =>
    request<{ authenticated: boolean; session_version: number }>(
      "/api/auth/logout-all",
      { method: "POST" }
    ),
  getSecurityStatus: () => request<SecurityStatus>("/api/security/status"),
  setupTotp: () =>
    request<{ secret: string; otpauth_uri: string }>(
      "/api/security/totp/setup",
      { method: "POST" }
    ),
  enableTotp: (code: string) =>
    request<{ enabled: boolean; recovery_codes: string[] }>(
      "/api/security/totp/enable",
      { method: "POST", body: JSON.stringify({ code }) }
    ),
  disableTotp: (password: string, code: string) =>
    request<{ enabled: boolean }>("/api/security/totp/disable", {
      method: "POST",
      body: JSON.stringify({ password, code }),
    }),
  parseCapture: (text: string) =>
    request<{ proposal: CaptureProposal }>("/api/capture/parse", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  applyCapture: (proposal: CaptureProposal) =>
    request<{ result: CaptureApplyResult }>("/api/capture/apply", {
      method: "POST",
      body: JSON.stringify({ proposal }),
    }),
  getTasks: (params?: {
    area?: string;
    status?: string;
    priority?: string;
    contact_id?: string;
    q?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.area) sp.set("area", params.area);
    if (params?.status) sp.set("status", params.status);
    if (params?.priority) sp.set("priority", params.priority);
    if (params?.contact_id) sp.set("contact_id", params.contact_id);
    if (params?.q) sp.set("q", params.q);
    const qs = sp.toString();
    return request<{ tasks: Task[] }>(`/api/tasks${qs ? `?${qs}` : ""}`);
  },
  createTask: (payload: {
    title: string;
    description?: string | null;
    status?: TaskStatus;
    area?: TaskArea;
    priority?: TaskPriority;
    due_date?: string | null;
    contact_id?: string | null;
    subtasks?: TaskSubtask[];
  }) =>
    request<{ task: Task }>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTask: (
    id: string,
    payload: Partial<{
      title: string;
      description: string | null;
      status: TaskStatus;
      area: TaskArea;
      priority: TaskPriority;
      due_date: string | null;
      contact_id: string | null;
      position: number;
      subtasks: TaskSubtask[];
    }>
  ) =>
    request<{ task: Task }>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTask: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/tasks/${id}`, {
      method: "DELETE",
    }),
  getTaskMonsters: () =>
    request<{ monsters: TaskMonster[] }>("/api/task-monsters"),
  updateTaskMonster: (
    area: TaskArea,
    payload: { name?: string; avatar_recipe?: string }
  ) =>
    request<{ monster: TaskMonster }>(
      `/api/task-monsters/${encodeURIComponent(area)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),
  getSubscriptions: (params?: { status?: string; category?: string }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set("status", params.status);
    if (params?.category) sp.set("category", params.category);
    const qs = sp.toString();
    return request<{ subscriptions: Subscription[] }>(
      `/api/subscriptions${qs ? `?${qs}` : ""}`
    );
  },
  createSubscription: (payload: {
    name: string;
    amount: number;
    currency?: string;
    billing_cycle?: SubscriptionCycle;
    next_billing_date?: string | null;
    category?: string;
    status?: SubscriptionStatus;
    payment_method?: string | null;
    notes?: string | null;
  }) =>
    request<{ subscription: Subscription }>("/api/subscriptions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateSubscription: (
    id: string,
    payload: Partial<{
      name: string;
      amount: number;
      currency: string;
      billing_cycle: SubscriptionCycle;
      next_billing_date: string | null;
      category: string;
      status: SubscriptionStatus;
      payment_method: string | null;
      notes: string | null;
    }>
  ) =>
    request<{ subscription: Subscription }>(`/api/subscriptions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  paySubscription: (id: string) =>
    request<{
      subscription: Subscription;
      previous_billing_date: string | null;
      next_billing_date: string;
    }>(`/api/subscriptions/${id}/pay`, {
      method: "POST",
    }),
  deleteSubscription: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/subscriptions/${id}`, {
      method: "DELETE",
    }),
  getDebts: (params?: {
    contact_id?: string;
    status?: string;
    direction?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.contact_id) sp.set("contact_id", params.contact_id);
    if (params?.status) sp.set("status", params.status);
    if (params?.direction) sp.set("direction", params.direction);
    const qs = sp.toString();
    return request<{ debts: Debt[] }>(`/api/debts${qs ? `?${qs}` : ""}`);
  },
  createDebt: (payload: {
    contact_id: string;
    direction: DebtDirection;
    amount: number;
    paid_amount?: number;
    currency?: string;
    concept: string;
    date?: string;
    due_date?: string | null;
    status?: DebtStatus;
    notes?: string | null;
  }) =>
    request<{ debt: Debt }>("/api/debts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDebt: (
    id: string,
    payload: Partial<{
      direction: DebtDirection;
      amount: number;
      paid_amount: number;
      currency: string;
      concept: string;
      date: string;
      due_date: string | null;
      status: DebtStatus;
      settled_at: string | null;
      notes: string | null;
    }>
  ) =>
    request<{ debt: Debt }>(`/api/debts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  payDebt: (
    id: string,
    payload: {
      amount: number;
      note?: string | null;
      date?: string | null;
    }
  ) =>
    request<{
      debt: Debt;
      settled: boolean;
      applied_amount: number;
      remaining: number;
    }>(`/api/debts/${id}/pay`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  settleAllContactDebts: (contactId: string) =>
    request<{ settled_count: number; debts: Debt[] }>(
      `/api/contacts/${contactId}/debts/settle-all`,
      {
        method: "POST",
      }
    ),
  deleteDebt: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/debts/${id}`, {
      method: "DELETE",
    }),
  getFinanceCategories: (type?: FinanceTransactionType) => {
    const qs = type ? `?type=${encodeURIComponent(type)}` : "";
    return request<{ categories: FinanceCategory[] }>(
      `/api/finance/categories${qs}`
    );
  },
  createFinanceCategory: (payload: {
    name: string;
    type: FinanceTransactionType;
    icon?: string;
    color?: string;
  }) =>
    request<{ category: FinanceCategory }>("/api/finance/categories", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateFinanceCategory: (
    id: string,
    payload: Partial<{
      name: string;
      icon: string;
      color: string;
      sort_order: number;
    }>
  ) =>
    request<{ category: FinanceCategory }>(`/api/finance/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteFinanceCategory: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/finance/categories/${id}`, {
      method: "DELETE",
    }),
  getFinanceMonth: (month?: string) => {
    const qs = month ? `?month=${encodeURIComponent(month)}` : "";
    return request<FinanceMonthData>(`/api/finance/month${qs}`);
  },
  createFinanceTransaction: (payload: {
    type: FinanceTransactionType;
    amount: number;
    currency?: string;
    category_id?: string | null;
    category_name?: string;
    category_icon?: string;
    date?: string;
    note?: string | null;
  }) =>
    request<{ transaction: FinanceTransaction }>("/api/finance/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateFinanceTransaction: (
    id: string,
    payload: Partial<{
      type: FinanceTransactionType;
      amount: number;
      currency: string;
      category_id: string | null;
      category_name: string;
      category_icon: string;
      date: string;
      note: string | null;
    }>
  ) =>
    request<{ transaction: FinanceTransaction }>(
      `/api/finance/transactions/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),
  deleteFinanceTransaction: (id: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/finance/transactions/${id}`,
      {
        method: "DELETE",
      }
    ),
  getSavingsGoals: (status?: SavingsGoalStatus) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return request<{ goals: SavingsGoal[] }>(`/api/finance/goals${qs}`);
  },
  createSavingsGoal: (payload: {
    name: string;
    target_amount: number;
    current_amount?: number;
    currency?: string;
    icon?: string;
    color?: string;
    deadline?: string | null;
    notes?: string | null;
  }) =>
    request<{ goal: SavingsGoal }>("/api/finance/goals", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateSavingsGoal: (
    id: string,
    payload: Partial<{
      name: string;
      target_amount: number;
      currency: string;
      icon: string;
      color: string;
      deadline: string | null;
      status: SavingsGoalStatus;
      notes: string | null;
    }>
  ) =>
    request<{ goal: SavingsGoal }>(`/api/finance/goals/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteSavingsGoal: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/finance/goals/${id}`, {
      method: "DELETE",
    }),
  getSavingsGoalEntries: (goalId: string) =>
    request<{ entries: SavingsGoalEntry[] }>(
      `/api/finance/goals/${goalId}/entries`
    ),
  addSavingsGoalEntry: (
    goalId: string,
    payload: {
      amount: number;
      date?: string;
      note?: string | null;
    }
  ) =>
    request<{ goal: SavingsGoal; entry: SavingsGoalEntry }>(
      `/api/finance/goals/${goalId}/entries`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  deleteSavingsGoalEntry: (goalId: string, entryId: string) =>
    request<{ deleted: boolean; id: string; goal: SavingsGoal }>(
      `/api/finance/goals/${goalId}/entries/${entryId}`,
      {
        method: "DELETE",
      }
    ),
  importContacts: (payload: {
    contacts: Array<{
      name: string;
      nickname?: string | null;
      circle?: Circle;
      birthday?: string | null;
      phone?: string | null;
      email?: string | null;
      city?: string | null;
      how_we_met?: string | null;
      notes?: string | null;
    }>;
    skip_duplicates?: boolean;
    default_circle?: Circle;
  }) =>
    request<{ imported: number; skipped: number; total: number }>(
      "/api/import/contacts",
      { method: "POST", body: JSON.stringify(payload) }
    ),
  importBackup: (payload: {
    mode: "merge" | "replace";
    bundle: Record<string, unknown>;
  }) =>
    request<{
      mode: "merge" | "replace";
      imported: {
        contacts: number;
        tags: number;
        preferences: number;
        gifts: number;
        interactions: number;
        relationships: number;
        tasks: number;
        subscriptions: number;
        debts: number;
      };
    }>("/api/import/backup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getHabits: (params?: { from?: string; to?: string }) => {
    const sp = new URLSearchParams();
    if (params?.from) sp.set("from", params.from);
    if (params?.to) sp.set("to", params.to);
    const qs = sp.toString();
    return request<{
      today: string;
      habits: Habit[];
      logs: HabitLog[];
    }>(`/api/habits${qs ? `?${qs}` : ""}`);
  },
  createHabit: (payload: {
    name: string;
    area: HabitArea;
    kind: HabitKind;
    target_value?: number;
    unit_label?: string | null;
    color?: HabitColor;
  }) =>
    request<{ habit: Habit }>("/api/habits", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateHabit: (
    id: string,
    payload: Partial<{
      name: string;
      area: HabitArea;
      kind: HabitKind;
      target_value: number;
      unit_label: string | null;
      color: HabitColor;
      sort_order: number;
    }>
  ) =>
    request<{ habit: Habit }>(`/api/habits/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteHabit: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/habits/${id}`, {
      method: "DELETE",
    }),
  setHabitLog: (habitId: string, date: string, value: number) =>
    request<{
      log: HabitLog | null;
      habit_id?: string;
      date?: string;
      value?: number;
      completed?: boolean;
    }>(`/api/habits/${habitId}/logs/${encodeURIComponent(date)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),

  // Passkeys (WebAuthn)
  getPasskeys: () =>
    request<{ passkeys: PasskeyItem[] }>("/api/security/passkeys"),
  getPasskeyRegisterOptions: () =>
    request<PasskeyRegisterOptions>("/api/security/passkeys/register/options", {
      method: "POST",
    }),
  verifyPasskeyRegister: (payload: {
    id: string;
    name: string;
    clientDataJSON: string;
    authenticatorData: string;
    publicKey: string;
    publicKeyAlgorithm?: number;
    transports?: string[];
  }) =>
    request<{ passkey: PasskeyItem }>("/api/security/passkeys/register/verify", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deletePasskey: (id: string) =>
    request<{ deleted: boolean; id: string }>(
      `/api/security/passkeys/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
  getPasskeyLoginOptions: () =>
    request<PasskeyLoginOptions>("/api/auth/passkeys/login/options", {
      method: "POST",
    }),
  verifyPasskeyLogin: (payload: {
    id: string;
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
  }) =>
    request<{ authenticated: boolean; auth_enabled: boolean }>(
      "/api/auth/passkeys/login/verify",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
};
