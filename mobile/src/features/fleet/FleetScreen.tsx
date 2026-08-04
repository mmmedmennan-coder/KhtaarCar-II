import { useMemo } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import {
  Badge,
  Body,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Heading,
  Loading,
  type BadgeTone,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useNavigation } from "../../navigation/NavigationContext";
import { useApi } from "../../api";
import { createCarsApi } from "../../api/cars";
import { useAuth } from "../auth/AuthContext";
import { canPublish, useFleet } from "./useFleet";
import { formatMAD } from "../../../../shared/format";
import type { CarStatus, DocumentStatus, OwnedCar } from "../../../../shared/types";

const STATUS_META: Record<CarStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  published: { label: "En ligne", tone: "success" },
  archived: { label: "Archivé", tone: "warning" },
};

const DOC_META: Record<DocumentStatus, { label: string; tone: BadgeTone }> = {
  unuploaded: { label: "Documents manquants", tone: "neutral" },
  pending: { label: "Documents en vérification", tone: "warning" },
  verified: { label: "Documents validés", tone: "success" },
  rejected: { label: "Documents refusés", tone: "danger" },
};

export function FleetScreen() {
  const theme = useTheme();
  const client = useApi();
  const { user } = useAuth();
  const { navigate } = useNavigation();

  const carsApi = useMemo(() => createCarsApi(client), [client]);
  const { cars, stats, isLoading, error, reload, apply } = useFleet(carsApi, user?.agencyId);

  if (!user || user.role !== "agency") {
    return (
      <EmptyState
        title="Réservé aux agences"
        description="Connectez-vous avec un compte agence pour gérer une flotte."
      />
    );
  }

  if (isLoading && cars.length === 0) return <Loading label="Chargement de votre flotte…" />;
  if (error && cars.length === 0) return <ErrorState message={error} onRetry={() => void reload()} />;

  async function togglePublication(car: OwnedCar) {
    const next: CarStatus = car.status === "published" ? "archived" : "published";
    try {
      apply(await carsApi.setStatus(car.id, next));
    } catch {
      // The list keeps its last known-good state; pull-to-refresh re-syncs.
      await reload();
    }
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void reload()} />}
    >
      <View>
        <Heading>Ma flotte</Heading>
        <Body muted>
          {stats.total} véhicule{stats.total > 1 ? "s" : ""} · {stats.published} en ligne ·{" "}
          {formatMAD(stats.averagePrice)}/jour en moyenne
        </Body>
      </View>

      {stats.needingDocuments > 0 ? (
        <Card>
          <Body style={{ color: theme.colors.warning }}>
            {stats.needingDocuments} véhicule{stats.needingDocuments > 1 ? "s" : ""} en attente de
            documents validés. Ils ne peuvent pas être publiés tant que ce n'est pas fait.
          </Body>
        </Card>
      ) : null}

      {cars.length === 0 ? (
        <EmptyState
          title="Aucun véhicule"
          description="Ajoutez votre premier véhicule depuis l'application web ou ci-dessous."
        />
      ) : (
        cars.map((car) => {
          const status = STATUS_META[car.status];
          const docs = DOC_META[car.documents.status];
          const publishable = canPublish(car);

          return (
            <Card key={car.id} style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: theme.spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Body>
                    {car.make} {car.model} · {car.year}
                  </Body>
                  <Body muted>{formatMAD(car.basePrice)}/jour · plancher {formatMAD(car.minPrice)}</Body>
                </View>
                <Badge label={status.label} tone={status.tone} />
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs }}>
                <Badge label={docs.label} tone={docs.tone} />
                <Badge
                  label={car.bookingFlow === "instant" ? "Réservation instantanée" : "Sur validation"}
                  tone="neutral"
                />
                {car.blockedDates.length > 0 ? (
                  <Badge label={`${car.blockedDates.length} jour(s) bloqué(s)`} tone="neutral" />
                ) : null}
              </View>

              {car.documents.status === "rejected" && car.documents.rejectionReason ? (
                <Body style={{ color: theme.colors.danger }}>
                  Refus : {car.documents.rejectionReason}
                </Body>
              ) : null}

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm }}>
                <Button
                  label="Calendrier"
                  variant="secondary"
                  onPress={() => navigate("agencyCarForm", { carId: car.id })}
                />
                <Button
                  label={car.status === "published" ? "Retirer" : "Publier"}
                  onPress={() => void togglePublication(car)}
                  disabled={car.status !== "published" && !publishable}
                />
              </View>
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}
