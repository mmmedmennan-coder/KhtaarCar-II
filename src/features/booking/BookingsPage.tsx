import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { Modal } from "../../shared/components/ui/Modal";
import { Textarea } from "../../shared/components/ui/Select";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import {
  BOOKING_STATUS_META,
  bookingsApi,
  type Booking,
  type RefundPreview,
} from "../../shared/api/bookings";
import { formatDate, formatMAD } from "../../../shared/format";

type Action = { kind: "reject" | "cancel"; booking: Booking };

/**
 * Bookings list, shared by both sides of the marketplace.
 *
 * A renter sees their own rentals and can cancel; an agency sees requests
 * against its fleet and can approve or refuse them. The server decides which
 * set comes back, so this component never filters by role itself.
 */
export function BookingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState<RefundPreview | null>(null);
  const [isBusy, setBusy] = useState(false);

  const isAgency = user?.role === "agency";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBookings((await bookingsApi.list({ pageSize: 50 })).items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les réservations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (updated: Booking) =>
    setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));

  async function approve(booking: Booking) {
    try {
      replace(await bookingsApi.approve(booking.id));
      toast({ title: "Demande approuvée", variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  /** Cancelling shows the real refund first — no surprises after the fact. */
  async function openCancel(booking: Booking) {
    setAction({ kind: "cancel", booking });
    setReason("");
    setRefund(null);
    try {
      setRefund(await bookingsApi.refundPreview(booking.id));
    } catch {
      setRefund(null);
    }
  }

  async function confirmAction() {
    if (!action) return;
    setBusy(true);
    try {
      const updated =
        action.kind === "reject"
          ? await bookingsApi.reject(action.booking.id, reason)
          : await bookingsApi.cancel(action.booking.id, reason);

      replace(updated);
      setAction(null);
      toast({
        title: action.kind === "reject" ? "Demande refusée" : "Réservation annulée",
        description:
          updated.refundAmount !== undefined && updated.refundAmount > 0
            ? `Remboursement de ${formatMAD(updated.refundAmount)}.`
            : undefined,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return <EmptyState title="Connectez-vous" description="Vos réservations apparaîtront ici." />;
  }

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <header>
        <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
          {isAgency ? "Demandes de réservation" : "Mes réservations"}
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          {bookings.length} réservation{bookings.length > 1 ? "s" : ""}
        </p>
      </header>

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <EmptyState
          title={isAgency ? "Aucune demande pour l'instant" : "Aucune réservation"}
          description={
            isAgency
              ? "Les demandes sur vos véhicules apparaîtront ici."
              : "Parcourez le catalogue pour réserver votre premier véhicule."
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {bookings.map((booking) => {
            const meta = BOOKING_STATUS_META[booking.status];
            const canApprove = isAgency && booking.status === "pending";
            const canCancel = !["cancelled", "rejected", "completed", "payout_released", "vehicle_picked_up"].includes(
              booking.status
            );

            return (
              <li key={booking.id}>
                <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <img
                    src={booking.carImage}
                    alt={`${booking.carMake} ${booking.carModel}`}
                    className="h-24 w-full rounded-lg object-cover sm:w-36"
                    loading="lazy"
                  />

                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-medium" style={{ color: "var(--text-primary)" }}>
                        {booking.carMake} {booking.carModel}
                      </h2>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      {booking.negotiationId && <Badge tone="accent">Prix négocié</Badge>}
                    </div>

                    <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                      Du {formatDate(booking.startDate)} au {formatDate(booking.endDate)}
                    </p>
                    <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                      {formatMAD(booking.totalPrice)} · {formatMAD(booking.pricePerDay)}/jour
                      {isAgency && ` · ${booking.renterName}`}
                    </p>

                    {booking.rejectionReason && (
                      <p className="mt-1 text-xs text-red-500">Refusée : {booking.rejectionReason}</p>
                    )}
                    {booking.cancellationReason && (
                      <p className="mt-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
                        Annulée : {booking.cancellationReason}
                        {booking.refundAmount !== undefined &&
                          ` · remboursé ${formatMAD(booking.refundAmount)}`}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canApprove && (
                      <>
                        <Button size="sm" onClick={() => approve(booking)}>
                          Approuver
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAction({ kind: "reject", booking });
                            setReason("");
                            setRefund(null);
                          }}
                        >
                          Refuser
                        </Button>
                      </>
                    )}
                    {canCancel && !canApprove && (
                      <Button size="sm" variant="outline" onClick={() => openCancel(booking)}>
                        Annuler
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={action !== null}
        onClose={() => setAction(null)}
        title={action?.kind === "reject" ? "Refuser la demande" : "Annuler la réservation"}
        size="sm"
      >
        <div className="flex flex-col gap-4 p-5">
          {action?.kind === "cancel" && refund && (
            <p
              className="rounded-lg px-3 py-2 text-sm"
              style={{ background: "var(--surface-hover)", color: "var(--text-secondary)" }}
            >
              {refund.explanation}
              {refund.refundAmount > 0 && ` Remboursement : ${formatMAD(refund.refundAmount)}.`}
            </p>
          )}

          <Textarea
            label="Motif"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Expliquez brièvement la raison."
          />

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAction(null)}>
              Retour
            </Button>
            <Button
              variant="destructive"
              onClick={confirmAction}
              loading={isBusy}
              disabled={reason.trim().length < 3}
            >
              Confirmer
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
