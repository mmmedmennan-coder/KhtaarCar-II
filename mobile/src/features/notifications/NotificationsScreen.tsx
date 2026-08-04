import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Badge, Body, Button, Card, EmptyState, ErrorState, Heading, Loading } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import {
  NOTIFICATION_TYPE_LABELS,
  applyRead,
  applyReadAll,
  createNotificationsApi,
  type AppNotification,
} from "../../api/notifications";
import { formatRelative } from "../../../../shared/format";

export function NotificationsScreen() {
  const theme = useTheme();
  const client = useApi();
  const api = useMemo(() => createNotificationsApi(client), [client]);

  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.list();
      setItems(data.items);
      setUnread(data.unread);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger les notifications.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  function open(notification: AppNotification) {
    // Optimistic: the badge drops immediately, and a failed mark-read is
    // reconciled by the next refresh rather than interrupting the user.
    const next = applyRead(items, unread, notification.id);
    setItems(next.items);
    setUnread(next.unread);
    if (!notification.read) {
      void api.markRead(notification.id).catch(() => void load());
    }
  }

  async function markAll() {
    const next = applyReadAll(items);
    setItems(next.items);
    setUnread(next.unread);
    try {
      await api.markAllRead();
    } catch {
      await load();
    }
  }

  if (isLoading && items.length === 0) return <Loading label="Chargement des notifications…" />;
  if (error && items.length === 0) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Heading style={{ marginBottom: 0 }}>Notifications</Heading>
        {unread > 0 ? <Badge label={`${unread} non lue(s)`} tone="info" /> : null}
      </View>

      {unread > 0 ? (
        <Button label="Tout marquer comme lu" variant="secondary" onPress={() => void markAll()} />
      ) : null}

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      {items.length === 0 ? (
        <EmptyState
          title="Aucune notification"
          description="Les alertes sur vos réservations et paiements apparaîtront ici."
        />
      ) : (
        items.map((notification) => (
          <Pressable
            key={notification.id}
            onPress={() => open(notification)}
            accessibilityRole="button"
            accessibilityLabel={notification.title}
          >
            <Card
              style={{
                gap: theme.spacing.xs,
                borderLeftWidth: notification.read ? 1 : 4,
                borderLeftColor: notification.read ? theme.colors.border : theme.colors.primary,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: theme.spacing.sm,
                }}
              >
                <Body style={{ flex: 1, fontWeight: notification.read ? "400" : "700" }}>
                  {notification.title}
                </Body>
                <Badge label={NOTIFICATION_TYPE_LABELS[notification.type]} tone="neutral" />
              </View>
              <Body muted>{notification.message}</Body>
              <Body muted style={{ fontSize: theme.fontSize.xs }}>
                {formatRelative(notification.createdAt)}
              </Body>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}
