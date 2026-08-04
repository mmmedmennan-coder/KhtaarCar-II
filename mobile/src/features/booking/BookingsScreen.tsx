import { useCallback, useEffect, useMemo, useState } from "react";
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
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import {
  BOOKING_STATUS_LABELS,
  createBookingsApi,
  isActionable,
  type Booking,
  type BookingStatus,
} from "../../api/bookings";
import { canOfferPickupConfirmation, createPaymentsApi } from "../../api/payments";
import { useAuth } from "../auth/AuthContext";
import { formatDate, formatMAD } from "../../../../shared/format";

const STATUS_TONES: Record<BookingStatus, BadgeTone> = {
  pending: "warning",
  paid_reserved: "success",
  approved: "success",
  rejected: "danger",
  vehicle_picked_up: "info",
  payout_released: "info",
  completed: "neutral",
  cancelled: "danger",
};

export function BookingsScreen() {
  const theme = useTheme();
  const client = useApi();
  const { user } = useAuth();
  const bookingsApi = useMemo(() => createBookingsApi(client), [client]);
  const paymentsApi = useMemo(() => createPaymentsApi(client), [client]);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAgency = user?.role === "agency";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBookings((await bookingsApi.list({ pageSize: 50 })).items);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Impossible de charger les réservations."
      );
    } finally {
      setLoading(false);
    }
  }, [bookingsApi]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (updated: Booking) =>
    setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));

  async function act(booking: Booking, kind: "approve" | "cancel" | "confirmPickup") {
    setBusyId(booking.id);
    try {
      const updated =
        kind === "approve"
          ? await bookingsApi.approve(booking.id)
          : kind === "confirmPickup"
            ? await paymentsApi.confirmPickup(booking.id)
            : await bookingsApi.cancel(booking.id, "Annulée depuis l'application mobile");
      replace(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action impossible.");
    } finally {
      setBusyId(null);
    }
  }

  if (!user) {
    return <EmptyState title="Connectez-vous" description="Vos réservations apparaîtront ici." />;
  }
  if (isLoading && bookings.length === 0) return <Loading label="Chargement des réservations…" />;
  if (error && bookings.length === 0) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
    >
      <View>
        <Heading>{isAgency ? "Demandes reçues" : "Mes réservations"}</Heading>
        <Body muted>
          {bookings.length} réservation{bookings.length > 1 ? "s" : ""}
        </Body>
      </View>

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      {bookings.length === 0 ? (
        <EmptyState
          title={isAgency ? "Aucune demande" : "Aucune réservation"}
          description={
            isAgency
              ? "Les demandes sur vos véhicules apparaîtront ici."
              : "Parcourez le catalogue pour réserver un véhicule."
          }
        />
      ) : (
        bookings.map((booking) => {
          const canApprove = isAgency && booking.status === "pending";
          // Confirming pickup is what releases the agency's money, so it is
          // the renter's action alone and only once the rental has started.
          const canConfirmPickup = !isAgency && canOfferPickupConfirmation(booking);
          const canCancel = isActionable(booking.status) && !canApprove;

          return (
            <Card key={booking.id} style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: theme.spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Body>
                    {booking.carMake} {booking.carModel}
                  </Body>
                  <Body muted>
                    {formatDate(booking.startDate)} → {formatDate(booking.endDate)}
                  </Body>
                </View>
                <Badge
                  label={BOOKING_STATUS_LABELS[booking.status]}
                  tone={STATUS_TONES[booking.status]}
                />
              </View>

              <Body>
                {formatMAD(booking.totalPrice)} · {formatMAD(booking.pricePerDay)}/jour
                {isAgency ? ` · ${booking.renterName}` : ""}
              </Body>

              {booking.rejectionReason ? (
                <Body style={{ color: theme.colors.danger }}>
                  Refusée : {booking.rejectionReason}
                </Body>
              ) : null}
              {booking.cancellationReason ? (
                <Body muted>
                  Annulée : {booking.cancellationReason}
                  {booking.refundAmount !== undefined
                    ? ` · remboursé ${formatMAD(booking.refundAmount)}`
                    : ""}
                </Body>
              ) : null}

              <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
                {canApprove ? (
                  <Button
                    label="Approuver"
                    onPress={() => void act(booking, "approve")}
                    loading={busyId === booking.id}
                  />
                ) : null}
                {canConfirmPickup ? (
                  <Button
                    label="J'ai récupéré le véhicule"
                    onPress={() => void act(booking, "confirmPickup")}
                    loading={busyId === booking.id}
                  />
                ) : null}
                {canCancel ? (
                  <Button
                    label="Annuler"
                    variant="secondary"
                    onPress={() => void act(booking, "cancel")}
                    loading={busyId === booking.id}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}
