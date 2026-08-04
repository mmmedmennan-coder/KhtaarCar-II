import { useCallback, useEffect, useState } from "react";
import { Card } from "../../shared/components/ui/Card";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import {
  NOTIFICATION_TYPE_LABELS,
  notificationsApi,
  type NotificationPreference,
  type NotificationType,
} from "../../shared/api/notifications";

type Channel = "inApp" | "email" | "sms" | "push";

const CHANNELS: Array<{ key: Channel; label: string }> = [
  { key: "inApp", label: "Dans l'app" },
  { key: "email", label: "E-mail" },
  { key: "sms", label: "SMS" },
  { key: "push", label: "Push" },
];

/**
 * Per-type delivery preferences.
 *
 * "Dans l'app" is shown but locked: the in-app record is how a user finds out
 * why something happened after the fact, so the server keeps it on regardless.
 * Showing it disabled is more honest than hiding it and silently ignoring the
 * setting.
 */
export function NotificationPreferences() {
  const { toast } = useToast();
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPreferences(await notificationsApi.preferences());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger vos préférences.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(type: NotificationType, channel: Channel, next: boolean) {
    const key = `${type}:${channel}`;
    setBusy(key);

    const previous = preferences;
    setPreferences((prev) =>
      prev.map((p) => (p.type === type ? { ...p, [channel]: next, isDefault: false } : p))
    );

    try {
      await notificationsApi.updatePreference(type, { [channel]: next });
    } catch (err) {
      setPreferences(previous);
      toast({
        title: "Enregistrement impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  if (isLoading) return <Skeleton className="h-64" />;
  if (error) {
    return (
      <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
        {error}
      </p>
    );
  }

  return (
    <Card className="flex flex-col gap-4 p-6">
      <header>
        <h2 className="font-display text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
          Préférences de notification
        </h2>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Choisissez comment vous souhaitez être prévenu. Les notifications dans l'app sont toujours
          conservées afin que vous puissiez retrouver l'historique.
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr>
              <th className="p-2 text-left" style={{ color: "var(--text-secondary)" }}>
                Type
              </th>
              {CHANNELS.map((channel) => (
                <th key={channel.key} className="p-2 text-center" style={{ color: "var(--text-secondary)" }}>
                  {channel.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preferences.map((preference) => (
              <tr key={preference.type} className="border-t" style={{ borderColor: "var(--border-subtle)" }}>
                <th scope="row" className="p-2 text-left font-normal" style={{ color: "var(--text-primary)" }}>
                  {NOTIFICATION_TYPE_LABELS[preference.type]}
                </th>
                {CHANNELS.map((channel) => {
                  const locked = channel.key === "inApp";
                  return (
                    <td key={channel.key} className="p-2 text-center">
                      <input
                        type="checkbox"
                        checked={preference[channel.key]}
                        disabled={locked || busy === `${preference.type}:${channel.key}`}
                        onChange={(e) => toggle(preference.type, channel.key, e.target.checked)}
                        aria-label={`${NOTIFICATION_TYPE_LABELS[preference.type]} — ${channel.label}`}
                        title={locked ? "Toujours activé" : undefined}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
