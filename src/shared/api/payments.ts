import { api } from "./client";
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

export interface PayoutList {
  items: Payout[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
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
  /** Earned but still held by the platform — not yet spendable. */
  pendingNet: number;
  /** Actually paid out to date. */
  releasedNet: number;
}

export const paymentsApi = {
  /** The renter confirms they have the keys, starting the release. */
  confirmPickup: (bookingId: string) =>
    api.post<Booking>("/api/escrow/confirm-pickup", { bookingId }),

  release: (bookingId: string, notes?: string) =>
    api.post<{ booking: Booking; payout: Payout }>("/api/escrow/release", { bookingId, notes }),

  reverse: (payoutId: string, reason: string) =>
    api.post<Payout>(`/api/escrow/payouts/${payoutId}/reverse`, { reason }),

  /** `null` when no payout row exists yet (server answers 204). */
  payoutForBooking: (bookingId: string) =>
    api.get<Payout | undefined>(`/api/escrow/bookings/${bookingId}/payout`).then((p) => p ?? null),

  listPayouts: (filters: { status?: PayoutStatus; page?: number; pageSize?: number } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && String(value) !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<PayoutList>(`/api/payouts${qs ? `?${qs}` : ""}`);
  },

  earnings: () => api.get<Earnings>("/api/payouts/earnings"),
};

export const PAYOUT_STATUS_META: Record<
  PayoutStatus,
  { label: string; tone: "neutral" | "success" | "warning" | "error" }
> = {
  pending: { label: "En attente de libération", tone: "warning" },
  released: { label: "Versé", tone: "success" },
  failed: { label: "Échec", tone: "error" },
  reversed: { label: "Suspendu", tone: "error" },
};
