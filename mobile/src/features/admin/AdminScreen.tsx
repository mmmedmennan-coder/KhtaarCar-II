import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import {
  Badge,
  Body,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Heading,
  Loading,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import { useAuth } from "../auth/AuthContext";
import {
  createAdminApi,
  dropDecided,
  totalPending,
  validateReason,
  type AdminAgency,
  type AdminAnalytics,
  type AdminCar,
  type AdminReport,
  type AdminUser,
} from "../../api/admin";
import { formatMAD } from "../../../../shared/format";

type Queue = "users" | "agencies" | "vehicles" | "reports";

const QUEUE_LABELS: Record<Queue, string> = {
  users: "Utilisateurs",
  agencies: "Agences",
  vehicles: "Véhicules",
  reports: "Signalements",
};

/**
 * The back office on a phone.
 *
 * Scoped to the work an admin actually does away from a desk: clearing the
 * verification queues and triaging reports. Everything that needs careful
 * reading — analytics tables, commission changes, staff creation — stays on
 * the web dashboard rather than being cramped into a small screen.
 */
export function AdminScreen() {
  const theme = useTheme();
  const client = useApi();
  const { user } = useAuth();
  const api = useMemo(() => createAdminApi(client), [client]);

  const [queue, setQueue] = useState<Queue>("users");
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [agencies, setAgencies] = useState<AdminAgency[]>([]);
  const [cars, setCars] = useState<AdminCar[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);

  const isAdmin = user?.role === "admin" || user?.role === "superadmin";

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [summary, pendingUsers, pendingAgencies, pendingCars, openReports] = await Promise.all([
        api.analytics(),
        api.listUsers({ docStatus: "pending" }),
        api.listAgencies({ docStatus: "pending" }),
        api.listCars({ docStatus: "pending" }),
        api.listReports({ status: "open" }),
      ]);
      setAnalytics(summary);
      setUsers(pendingUsers.items);
      setAgencies(pendingAgencies.items);
      setCars(pendingCars.items);
      setReports(openReports.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger l'administration.");
    } finally {
      setLoading(false);
    }
  }, [api, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isAdmin) {
    return (
      <EmptyState
        title="Accès réservé"
        description="Cette section est réservée à l'équipe d'administration."
      />
    );
  }

  if (isLoading && !analytics) return <Loading label="Chargement de l'administration…" />;
  if (error && !analytics) return <ErrorState message={error} onRetry={() => void load()} />;

  /**
   * Applies a verdict, clearing the reason box only on success.
   *
   * Keeping the text on failure matters: an admin who wrote three sentences
   * of rejection detail should not have to retype them because the request
   * timed out.
   */
  async function decide(
    kind: "user" | "agency" | "car",
    id: string,
    decision: "approve" | "reject"
  ) {
    const invalid = validateReason(decision, reason);
    if (invalid) {
      setError(invalid);
      return;
    }

    setError(null);
    const payload = { decision, ...(reason.trim() ? { reason: reason.trim() } : {}) };

    try {
      if (kind === "user") {
        await api.reviewUserDocuments(id, payload);
        setUsers((prev) => dropDecided(prev, id));
      } else if (kind === "agency") {
        await api.reviewAgencyDocuments(id, payload);
        setAgencies((prev) => dropDecided(prev, id));
      } else {
        await api.reviewCarDocuments(id, payload);
        setCars((prev) => dropDecided(prev, id));
      }
      setReason("");
      setActiveId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action impossible.");
    }
  }

  async function resolveReport(id: string, status: "resolved" | "dismissed") {
    try {
      await api.resolveReport(id, status, reason.trim() || undefined);
      setReports((prev) => dropDecided(prev, id));
      setReason("");
      setActiveId(null);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action impossible.");
    }
  }

  const counts: Record<Queue, number> = {
    users: users.length,
    agencies: agencies.length,
    vehicles: cars.length,
    reports: reports.length,
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
    >
      <Heading>Administration</Heading>

      {analytics ? (
        <Card style={{ gap: theme.spacing.xs }}>
          <Body muted style={{ fontSize: theme.fontSize.xs }}>
            {totalPending(analytics.queues)} élément(s) en attente
          </Body>
          <Body>Volume total : {formatMAD(analytics.revenue.gmv)}</Body>
          <Body muted>
            Commission encaissée : {formatMAD(analytics.revenue.releasedCommission)} ·{" "}
            {formatMAD(analytics.revenue.pendingCommission)} sous séquestre
          </Body>
          <Body muted style={{ fontSize: theme.fontSize.xs }}>
            Taux actuel : {analytics.commission.pct} % · annulations{" "}
            {analytics.cancellationRate} %
          </Body>
        </Card>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
        {(Object.keys(QUEUE_LABELS) as Queue[]).map((name) => (
          <Button
            key={name}
            label={`${QUEUE_LABELS[name]}${counts[name] > 0 ? ` (${counts[name]})` : ""}`}
            variant={queue === name ? "primary" : "secondary"}
            onPress={() => {
              setQueue(name);
              setActiveId(null);
              setReason("");
            }}
          />
        ))}
      </View>

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      {queue === "users" &&
        (users.length === 0 ? (
          <EmptyState title="File vide" description="Aucun document d'identité à valider." />
        ) : (
          users.map((item) => (
            <Card key={item.id} style={{ gap: theme.spacing.sm }}>
              <Body>{item.name}</Body>
              <Body muted style={{ fontSize: theme.fontSize.xs }}>
                {item.email} · {item.role}
              </Body>
              <Badge label={`docs : ${item.documents.status}`} tone="warning" />
              {activeId === item.id ? (
                <Field
                  label="Motif (obligatoire en cas de refus)"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  maxLength={500}
                />
              ) : null}
              <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                <Button label="Valider" onPress={() => void decide("user", item.id, "approve")} />
                <Button
                  label="Refuser"
                  variant="danger"
                  onPress={() => {
                    if (activeId === item.id) {
                      void decide("user", item.id, "reject");
                    } else {
                      setActiveId(item.id);
                      setReason("");
                    }
                  }}
                />
              </View>
            </Card>
          ))
        ))}

      {queue === "agencies" &&
        (agencies.length === 0 ? (
          <EmptyState title="File vide" description="Aucun dossier d'agence à valider." />
        ) : (
          agencies.map((item) => (
            <Card key={item.id} style={{ gap: theme.spacing.sm }}>
              <Body>{item.name}</Body>
              <Body muted style={{ fontSize: theme.fontSize.xs }}>
                {item.city} · {item.carCount} véhicule(s)
              </Body>
              {activeId === item.id ? (
                <Field
                  label="Motif (obligatoire en cas de refus)"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  maxLength={500}
                />
              ) : null}
              <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                <Button label="Valider" onPress={() => void decide("agency", item.id, "approve")} />
                <Button
                  label="Refuser"
                  variant="danger"
                  onPress={() => {
                    if (activeId === item.id) {
                      void decide("agency", item.id, "reject");
                    } else {
                      setActiveId(item.id);
                      setReason("");
                    }
                  }}
                />
              </View>
            </Card>
          ))
        ))}

      {queue === "vehicles" &&
        (cars.length === 0 ? (
          <EmptyState title="File vide" description="Aucun véhicule à valider." />
        ) : (
          cars.map((item) => (
            <Card key={item.id} style={{ gap: theme.spacing.sm }}>
              <Body>
                {item.make} {item.model} ({item.year})
              </Body>
              <Body muted style={{ fontSize: theme.fontSize.xs }}>
                {item.agencyName} · {item.city}
              </Body>
              {activeId === item.id ? (
                <Field
                  label="Motif (obligatoire en cas de refus)"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  maxLength={500}
                />
              ) : null}
              <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                <Button label="Valider" onPress={() => void decide("car", item.id, "approve")} />
                <Button
                  label="Refuser"
                  variant="danger"
                  onPress={() => {
                    if (activeId === item.id) {
                      void decide("car", item.id, "reject");
                    } else {
                      setActiveId(item.id);
                      setReason("");
                    }
                  }}
                />
              </View>
            </Card>
          ))
        ))}

      {queue === "reports" &&
        (reports.length === 0 ? (
          <EmptyState title="File vide" description="Aucun signalement ouvert." />
        ) : (
          reports.map((item) => (
            <Card key={item.id} style={{ gap: theme.spacing.sm }}>
              <Badge label={item.reason} tone="danger" />
              <Body>
                {item.reporter?.name ?? "Un utilisateur"} a signalé{" "}
                {item.reportedUser?.name ??
                  (item.car ? `${item.car.make} ${item.car.model}` : "une conversation")}
              </Body>
              {item.details ? <Body muted>{item.details}</Body> : null}
              {activeId === item.id ? (
                <Field
                  label="Note de résolution"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  maxLength={1000}
                />
              ) : null}
              <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                <Button
                  label="Résoudre"
                  onPress={() => {
                    if (activeId === item.id) {
                      void resolveReport(item.id, "resolved");
                    } else {
                      setActiveId(item.id);
                      setReason("");
                    }
                  }}
                />
                <Button
                  label="Classer"
                  variant="secondary"
                  onPress={() => void resolveReport(item.id, "dismissed")}
                />
              </View>
            </Card>
          ))
        ))}
    </ScrollView>
  );
}
