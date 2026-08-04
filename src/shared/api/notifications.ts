import { api } from "./client";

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
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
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

export const notificationsApi = {
  list: (
    filters: { type?: NotificationType; unreadOnly?: boolean; page?: number; pageSize?: number } = {}
  ) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && String(value) !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<NotificationList>(`/api/notifications${qs ? `?${qs}` : ""}`);
  },

  /** Cheap enough to poll for the navbar badge. */
  unreadCount: () => api.get<{ unread: number }>("/api/notifications/unread-count"),

  markRead: (id: string) => api.post<AppNotification>(`/api/notifications/${id}/read`),

  markAllRead: () => api.post<{ updated: number }>("/api/notifications/read-all"),

  remove: (id: string) => api.delete<void>(`/api/notifications/${id}`),

  preferences: () => api.get<NotificationPreference[]>("/api/notifications/preferences"),

  updatePreference: (
    type: NotificationType,
    patch: { inApp?: boolean; email?: boolean; sms?: boolean; push?: boolean }
  ) => api.patch<NotificationPreference>(`/api/notifications/preferences/${type}`, patch),

  registerPushToken: (token: string, platform: "ios" | "android" | "web") =>
    api.post<{ id: string }>("/api/notifications/push-tokens", { token, platform }),
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  booking: "Réservations",
  payment: "Paiements",
  negotiation: "Négociations",
  message: "Messages",
  review: "Avis",
  document: "Documents",
  account: "Compte et sécurité",
  system: "Annonces de la plateforme",
};

export const NOTIFICATION_TYPE_TONES: Record<
  NotificationType,
  "neutral" | "success" | "warning" | "error" | "info" | "accent"
> = {
  booking: "success",
  payment: "accent",
  negotiation: "warning",
  message: "info",
  review: "neutral",
  document: "warning",
  account: "error",
  system: "neutral",
};
