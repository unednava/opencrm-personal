export type Circle = "Familia" | "Amigos" | "Conocidos" | "Trabajo";

export const CIRCLES: Circle[] = ["Familia", "Amigos", "Conocidos", "Trabajo"];

export type TaskStatus = "todo" | "in_progress" | "waiting" | "done";
export const TASK_STATUSES: TaskStatus[] = [
  "todo",
  "in_progress",
  "waiting",
  "done",
];

export type TaskArea = "Trabajo" | "Personal" | "Proyectos";
export const TASK_AREAS: TaskArea[] = ["Trabajo", "Personal", "Proyectos"];

export type TaskPriority = "alta" | "media" | "baja";
export const TASK_PRIORITIES: TaskPriority[] = ["alta", "media", "baja"];

export interface TaskContactRef {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
}

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export type MonsterMood = "calm" | "restless" | "rowdy";

export interface TaskMonster {
  area: TaskArea;
  name: string;
  avatar_recipe: string;
  updated_at: string;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  area: TaskArea;
  priority: TaskPriority;
  due_date: string | null;
  contact_id: string | null;
  position: number;
  subtasks?: TaskSubtask[];
  created_at: string;
  updated_at: string;
  contact?: TaskContactRef | null;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  count?: number;
}

export interface Contact {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
  birthday: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  how_we_met: string | null;
  ideal_contact_frequency_days: number | null;
  last_contact_at: string | null;
  notes: string | null;
  is_me?: boolean;
  me_relation?: string | null;
  created_at: string;
  updated_at: string;
  tags?: Tag[];
}

export interface Preference {
  id: string;
  contact_id: string;
  category: string;
  value: string;
  notes: string | null;
  created_at: string;
}

export type GiftDirection = "given" | "received";
export type GiftStatus = "idea" | "planned" | "completed";
export type GiftStage =
  | "wishlist"
  | "cart"
  | "purchased"
  | "wrapped"
  | "delivered";

export interface Gift {
  id: string;
  contact_id: string;
  direction: GiftDirection;
  item: string;
  occasion: string | null;
  date: string | null;
  status: GiftStatus;
  stage?: GiftStage | null;
  price: number | null;
  notes: string | null;
  store_name?: string | null;
  store_url?: string | null;
  reaction_rating?: number | null;
  reaction_note?: string | null;
  created_at: string;
  contact_name?: string | null;
  contact_avatar?: string | null;
  contact_circle?: Circle | null;
}

export type InteractionSpeaker = "me" | "contact";

export interface Interaction {
  id: string;
  contact_id: string;
  date: string;
  channel: string | null;
  summary: string;
  pending_topics: string | null;
  speaker?: InteractionSpeaker;
  pending_done?: boolean;
  created_at: string;
}

export interface Relationship {
  id: string;
  contact_a_id: string;
  contact_b_id: string;
  relation_type: string;
  notes: string | null;
  created_at: string;
  other_contact?: {
    id: string;
    name: string;
    nickname: string | null;
    avatar: string | null;
    circle: Circle;
  };
}

export type SubscriptionCycle = "weekly" | "monthly" | "yearly";
export const SUBSCRIPTION_CYCLES: SubscriptionCycle[] = [
  "weekly",
  "monthly",
  "yearly",
];

export type SubscriptionStatus = "active" | "paused" | "cancelled";
export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  "active",
  "paused",
  "cancelled",
];

export interface Subscription {
  id: string;
  name: string;
  amount: number;
  currency: string;
  billing_cycle: SubscriptionCycle;
  next_billing_date: string | null;
  category: string;
  status: SubscriptionStatus;
  payment_method: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type DebtDirection = "owed_to_me" | "owed_by_me";
export const DEBT_DIRECTIONS: DebtDirection[] = ["owed_to_me", "owed_by_me"];

export type DebtStatus = "open" | "settled";
export const DEBT_STATUSES: DebtStatus[] = ["open", "settled"];

export interface Debt {
  id: string;
  contact_id: string;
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
  created_at: string;
  updated_at: string;
  contact?: TaskContactRef | null;
}

export type FinanceTransactionType = "expense" | "income";
export const FINANCE_TRANSACTION_TYPES: FinanceTransactionType[] = [
  "expense",
  "income",
];

export interface FinanceCategory {
  id: string;
  name: string;
  type: FinanceTransactionType;
  icon: string;
  color: string;
  sort_order: number;
  created_at: string;
}

export interface FinanceTransaction {
  id: string;
  type: FinanceTransactionType;
  amount: number;
  currency: string;
  category_id: string | null;
  category_name: string;
  category_icon: string;
  date: string;
  month_key: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinanceCategoryBreakdown {
  category_id: string | null;
  category_name: string;
  category_icon: string;
  total: number;
  count: number;
  pct: number;
}

export interface FinanceMonthCurrencySummary {
  currency: string;
  income_total: number;
  expense_total: number;
  balance: number;
  expense_by_category: FinanceCategoryBreakdown[];
  income_by_category: FinanceCategoryBreakdown[];
}

export interface FinanceMonthData {
  month: string;
  transactions: FinanceTransaction[];
  summary_by_currency: FinanceMonthCurrencySummary[];
}

export type SavingsGoalStatus = "active" | "completed" | "archived";
export const SAVINGS_GOAL_STATUSES: SavingsGoalStatus[] = [
  "active",
  "completed",
  "archived",
];

export interface SavingsGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  icon: string;
  color: string;
  deadline: string | null;
  status: SavingsGoalStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  entries_count?: number;
}

export interface SavingsGoalEntry {
  id: string;
  goal_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: string;
}

export interface ContactDetail extends Contact {
  tags: Tag[];
  preferences: Preference[];
  gifts: Gift[];
  interactions: Interaction[];
  relationships: Relationship[];
  debts: Debt[];
}

export interface UpcomingBirthday {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
  birthday: string;
  days_until: number;
  turning_age: number | null;
}

export interface FollowUpAlert {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
  ideal_contact_frequency_days: number;
  last_contact_at: string | null;
  days_since_contact: number | null;
  days_overdue: number;
}

export interface PendingTopicItem {
  interaction_id: string;
  contact_id: string;
  contact_name: string;
  circle: Circle;
  date: string;
  pending_topics: string;
}

export interface OwnerProfileSummary {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
}

export interface DashboardData {
  today: string;
  me: OwnerProfileSummary | null;
  stats: {
    total_contacts: number;
    by_circle: Record<Circle, number>;
    overdue_count: number;
    upcoming_birthdays_count: number;
    open_tasks_count: number;
    active_subscriptions_count: number;
    open_debts_count: number;
  };
  upcoming_birthdays: UpcomingBirthday[];
  follow_up_alerts: FollowUpAlert[];
  pending_topics: PendingTopicItem[];
  due_tasks: Task[];
  upcoming_subscriptions: Subscription[];
  open_debts: Debt[];
}

export interface GraphNode {
  id: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  circle: Circle;
  city: string | null;
  relation_count: number;
  is_me?: boolean;
  me_relation?: string | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  notes: string | null;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  me_id?: string | null;
}

export interface ExportBundle {
  exported_at: string;
  version: string;
  stats: {
    contacts: number;
    tags: number;
    preferences: number;
    gifts: number;
    interactions: number;
    relationships: number;
    tasks: number;
    subscriptions: number;
    debts: number;
    finance_categories?: number;
    finance_transactions?: number;
    savings_goals?: number;
    savings_goal_entries?: number;
    task_monsters?: number;
    habits?: number;
    habit_logs?: number;
  };
  contacts: ContactDetail[];
  tags: Tag[];
  relationships: Relationship[];
  tasks: Task[];
  subscriptions: Subscription[];
  debts: Debt[];
  finance_categories?: FinanceCategory[];
  finance_transactions?: FinanceTransaction[];
  savings_goals?: SavingsGoal[];
  savings_goal_entries?: SavingsGoalEntry[];
  task_monsters?: TaskMonster[];
  habits?: Habit[];
  habit_logs?: HabitLog[];
}

export interface AuthStatus {
  auth_enabled: boolean;
  authenticated: boolean;
  mcp_token_configured: boolean;
  ai_enabled: boolean;
  totp_enabled?: boolean;
  passkey_enabled?: boolean;
}

export interface PasskeyItem {
  id: string;
  name: string;
  algorithm: number;
  transports: string[];
  created_at: string;
  last_used_at: string | null;
}

export interface PasskeyRegisterOptions {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  excludeCredentials: Array<{ id: string; type: "public-key"; transports?: string[] }>;
  pubKeyCredParams: Array<{ type: "public-key"; alg: number }>;
  authenticatorSelection: {
    residentKey: "preferred";
    userVerification: "preferred";
  };
  timeout: number;
}

export interface PasskeyLoginOptions {
  challenge: string;
  rpId: string;
  allowCredentials: Array<{ id: string; type: "public-key"; transports?: string[] }>;
  userVerification: "preferred";
  timeout: number;
}

export interface SecurityEvent {
  id: string;
  event_type: string;
  ip: string | null;
  country: string | null;
  detail: string | null;
  created_at: string;
}

export interface SecurityStatus {
  auth_enabled: boolean;
  totp_enabled: boolean;
  recovery_codes_remaining: number;
  session_version: number;
  session_ttl_days: number;
  recent_events: SecurityEvent[];
}

export interface CaptureProposal {
  source: "workers-ai" | "rules";
  raw_text: string;
  contact: {
    mode: "existing" | "new";
    id: string | null;
    name: string;
    circle: Circle;
    city: string | null;
  };
  interaction: {
    include: boolean;
    date: string;
    channel: string;
    summary: string;
    pending_topics: string | null;
  };
  preferences: Array<{
    category: string;
    value: string;
    notes: string | null;
  }>;
  gifts: Array<{
    direction: GiftDirection;
    item: string;
    occasion: string | null;
    status: GiftStatus;
  }>;
}

export interface CaptureApplyResult {
  contact_id: string;
  contact_name: string;
  created_contact: boolean;
  created_interaction_id: string | null;
  created_preferences_count: number;
  created_gifts_count: number;
}

export type HabitArea = "Mañana" | "Trabajo" | "Aprendizaje" | "Noche";
export const HABIT_AREAS: HabitArea[] = [
  "Mañana",
  "Trabajo",
  "Aprendizaje",
  "Noche",
];

export type HabitKind = "boolean" | "counter" | "percent";
export const HABIT_KINDS: HabitKind[] = ["boolean", "counter", "percent"];

export type HabitColor = "emerald" | "sky" | "violet" | "indigo" | "amber";
export const HABIT_COLORS: HabitColor[] = [
  "emerald",
  "sky",
  "violet",
  "indigo",
  "amber",
];

export interface Habit {
  id: string;
  name: string;
  area: HabitArea;
  kind: HabitKind;
  target_value: number;
  unit_label: string | null;
  color: HabitColor;
  sort_order: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  date: string;
  value: number;
  completed: boolean;
  updated_at: string;
}

export interface HabitsTodaySummary {
  completed: number;
  total: number;
}
