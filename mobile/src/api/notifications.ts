import type { ApiClient } from "./client";

export type NotificationType =
  | "booking"
  | "payment"
  | "negotiation"
  | "message"
  | "review"
  | "document"
  | "account"
  | "system";

export type NotificationChannel = "in_app" | "email" | "sms" | "push";

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  readAt?: string;
  link?: string;
  channels: NotificationChannel[];
  createdAt: string;
}

export interface NotificationList {
  items: AppNotification[];
  total: number;
  unread: number;
}

export interface NotificationPreference {
  type: NotificationType;
  inApp: boolean;
  email: boolean;
  sms: boolean;
  push: boolean;
  isDefault: boolean;
}

export function createNotificationsApi(client: ApiClient) {
  return {
    list: (filters: { type?: NotificationType; unreadOnly?: boolean } = {}) => {
      const parts = Object.entries(filters)
        .filter(([, v]) => v !== undefined && String(v) !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      return client.get<NotificationList>(
        `/api/notifications${parts.length ? `?${parts.join("&")}` : ""}`
      );
    },

    unreadCount: () => client.get<{ unread: number }>("/api/notifications/unread-count"),

    markRead: (id: string) => client.post<AppNotification>(`/api/notifications/${id}/read`),

    markAllRead: () => client.post<{ updated: number }>("/api/notifications/read-all"),

    remove: (id: string) => client.delete<void>(`/api/notifications/${id}`),

    preferences: () => client.get<NotificationPreference[]>("/api/notifications/preferences"),

    updatePreference: (
      type: NotificationType,
      patch: { inApp?: boolean; email?: boolean; sms?: boolean; push?: boolean }
    ) => client.patch<NotificationPreference>(`/api/notifications/preferences/${type}`, patch),

    registerPushToken: (token: string, platform: "ios" | "android") =>
      client.post<{ id: string }>("/api/notifications/push-tokens", { token, platform }),

    removePushToken: (token: string) =>
      client.delete<void>(`/api/notifications/push-tokens/${encodeURIComponent(token)}`),
  };
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  booking: "Réservations",
  payment: "Paiements",
  negotiation: "Négociations",
  message: "Messages",
  review: "Avis",
  document: "Documents",
  account: "Compte et sécurité",
  system: "Annonces",
};

/**
 * Applies a local read optimistically.
 *
 * The badge has to drop the instant the user taps, so the list is updated
 * before the request lands. Exported separately so the arithmetic — including
 * "never go below zero" and "re-reading a read item changes nothing" — is
 * unit-testable.
 */
export function applyRead(
  items: readonly AppNotification[],
  unread: number,
  id: string
): { items: AppNotification[]; unread: number } {
  const target = items.find((n) => n.id === id);
  if (!target || target.read) return { items: [...items], unread };

  return {
    items: items.map((n) => (n.id === id ? { ...n, read: true } : n)),
    unread: Math.max(0, unread - 1),
  };
}

export function applyReadAll(items: readonly AppNotification[]): {
  items: AppNotification[];
  unread: number;
} {
  return { items: items.map((n) => ({ ...n, read: true })), unread: 0 };
}

/** A badge shows "9+" rather than an unbounded number. */
export function badgeLabel(unread: number, max = 9): string {
  if (unread <= 0) return "";
  return unread > max ? `${max}+` : String(unread);
}
