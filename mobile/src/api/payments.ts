import type { ApiClient } from "./client";
import type { Booking } from "./bookings";

export type PayoutStatus = "pending" | "released" | "failed" | "reversed";

export interface Payout {
  id: string;
  bookingId: string;
  agencyId: string;
  grossAmount: number;
  commissionPct: number;
  commissionAmount: number;
  netAmount: number;
  status: PayoutStatus;
  releasedAt?: string;
  autoReleased: boolean;
  notes?: string;
  createdAt: string;
}

interface Bucket {
  count: number;
  gross: number;
  commission: number;
  net: number;
}

export interface Earnings {
  pending: Bucket;
  released: Bucket;
  reversed: Bucket;
  failed: Bucket;
  commissionPct: number;
  pendingNet: number;
  releasedNet: number;
}

export function createPaymentsApi(client: ApiClient) {
  return {
    confirmPickup: (bookingId: string) =>
      client.post<Booking>("/api/escrow/confirm-pickup", { bookingId }),

    release: (bookingId: string, notes?: string) =>
      client.post<{ booking: Booking; payout: Payout }>("/api/escrow/release", {
        bookingId,
        notes,
      }),

    payoutForBooking: (bookingId: string) =>
      client
        .get<Payout | undefined>(`/api/escrow/bookings/${bookingId}/payout`)
        .then((p) => p ?? null),

    listPayouts: () => client.get<{ items: Payout[]; total: number }>("/api/payouts"),

    earnings: () => client.get<Earnings>("/api/payouts/earnings"),
  };
}

export type PaymentsApi = ReturnType<typeof createPaymentsApi>;

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  pending: "En attente de libération",
  released: "Versé",
  failed: "Échec",
  reversed: "Suspendu",
};

/**
 * Whether the renter should be shown a "confirm pickup" button.
 *
 * Confirming is what releases the agency's money, so it is offered only once
 * the rental has actually started and only to a booking still in flight.
 */
export function canOfferPickupConfirmation(
  booking: Pick<Booking, "status" | "startDate">,
  now: Date = new Date()
): boolean {
  if (!["approved", "paid_reserved"].includes(booking.status)) return false;
  return new Date(booking.startDate).getTime() <= now.getTime();
}
