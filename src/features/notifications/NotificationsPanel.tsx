import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import {
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_TONES,
  notificationsApi,
  type AppNotification,
  type NotificationType,
} from "../../shared/api/notifications";
import { formatRelative } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";

const FILTERS: Array<{ value: NotificationType | "all" | "unread"; label: string }> = [
  { value: "all", label: "Tout" },
  { value: "unread", label: "Non lues" },
  { value: "booking", label: "Réservations" },
  { value: "payment", label: "Paiements" },
  { value: "negotiation", label: "Négociations" },
  { value: "message", label: "Messages" },
];

export function NotificationsPanel({ onOpen }: { onOpen?: (link: string) => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<NotificationType | "all" | "unread">("all");
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await notificationsApi.list({
        pageSize: 50,
        ...(filter === "unread" ? { unreadOnly: true } : {}),
        ...(filter !== "all" && filter !== "unread" ? { type: filter } : {}),
      });
      setItems(data.items);
      setUnread(data.unread);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les notifications.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(notification: AppNotification) {
    // Reading is optimistic: the badge should drop the instant it is tapped,
    // and a failed mark-read is not worth interrupting the user for.
    if (!notification.read) {
      setItems((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n))
      );
      setUnread((n) => Math.max(0, n - 1));
      void notificationsApi.markRead(notification.id).catch(() => void load());
    }
    if (notification.link) onOpen?.(notification.link);
  }

  async function markAll() {
    try {
      const { updated } = await notificationsApi.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnread(0);
      toast({ title: `${updated} notification(s) marquée(s) comme lues`, variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  async function remove(id: string) {
    const previous = items;
    setItems((prev) => prev.filter((n) => n.id !== id));
    try {
      await notificationsApi.remove(id);
    } catch {
      setItems(previous);
      toast({ title: "Suppression impossible", variant: "error" });
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell size={20} aria-hidden="true" style={{ color: "var(--text-secondary)" }} />
          <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
            Notifications
          </h1>
          {unread > 0 && <Badge tone="accent">{unread} non lue(s)</Badge>}
        </div>
        {unread > 0 && (
          <Button size="sm" variant="outline" onClick={markAll}>
            <CheckCheck size={14} aria-hidden="true" />
            Tout marquer comme lu
          </Button>
        )}
      </header>

      <nav className="flex flex-wrap gap-1.5" aria-label="Filtres">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              filter === option.value
                ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
            )}
          >
            {option.label}
          </button>
        ))}
      </nav>

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="Aucune notification"
          description={
            filter === "unread"
              ? "Vous êtes à jour."
              : "Les alertes sur vos réservations et paiements apparaîtront ici."
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((notification) => (
            <li key={notification.id}>
              <Card
                className={cn(
                  "flex items-start gap-3 p-4 transition-colors",
                  !notification.read && "border-l-4 border-l-[var(--accent)]"
                )}
              >
                <button
                  type="button"
                  onClick={() => open(notification)}
                  className="flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn("text-sm", !notification.read && "font-semibold")}
                      style={{ color: "var(--text-primary)" }}
                    >
                      {notification.title}
                    </span>
                    <Badge tone={NOTIFICATION_TYPE_TONES[notification.type]}>
                      {NOTIFICATION_TYPE_LABELS[notification.type]}
                    </Badge>
                  </div>
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    {notification.message}
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {formatRelative(notification.createdAt)}
                  </p>
                </button>

                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => remove(notification.id)}
                  aria-label="Supprimer la notification"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
