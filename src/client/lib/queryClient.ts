import { QueryClient } from "@tanstack/react-query";

/**
 * Cliente compartido de TanStack Query para caché instantánea entre pantallas.
 * Mantiene los datos frescos 30s al cambiar de sección y se revalida en segundo
 * plano o al mutar cualquier dato con `invalidateCrmQueries()`.
 */
export const crmQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export const crmQueryKeys = {
  all: ["crm"] as const,
  me: () => ["crm", "me"] as const,
  dashboard: () => ["crm", "dashboard"] as const,
  contacts: (filters?: { q?: string; circle?: string; tag?: string }) =>
    ["crm", "contacts", filters ?? {}] as const,
  contact: (id: string) => ["crm", "contact", id] as const,
  tags: () => ["crm", "tags"] as const,
  tasks: (filters?: Record<string, string | undefined>) =>
    ["crm", "tasks", filters ?? {}] as const,
  taskMonsters: () => ["crm", "task-monsters"] as const,
  subscriptions: () => ["crm", "subscriptions"] as const,
  debts: (contactId?: string) => ["crm", "debts", contactId ?? "all"] as const,
  finance: (month?: string) => ["crm", "finance", month ?? "current"] as const,
  habits: (date?: string) => ["crm", "habits", date ?? "today"] as const,
  graph: () => ["crm", "graph"] as const,
};

export function invalidateCrmQueries(): Promise<void> {
  return crmQueryClient.invalidateQueries({ queryKey: crmQueryKeys.all });
}
