import { api } from "./client";
import type { PriceQuote } from "./cars";

export type BookingStatus =
  | "pending"
  | "paid_reserved"
  | "approved"
  | "rejected"
  | "vehicle_picked_up"
  | "payout_released"
  | "completed"
  | "cancelled";

export type PaymentMethod = "cash" | "card" | "bank_transfer";
export type PaymentStatus = "unpaid" | "paid" | "held_escrow" | "payout_released" | "refunded";

export interface Booking {
  id: string;
  carId: string;
  carMake: string;
  carModel: string;
  carImage: string;
  renterId: string;
  renterName: string;
  renterPhone: string;
  agencyId: string;
  startDate: string;
  endDate: string;
  pricePerDay: number;
  totalPrice: number;
  breakdown?: Omit<PriceQuote, "carId" | "available">;
  status: BookingStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  escrowReleaseTime?: string;
  deliveryRequested: boolean;
  deliveryAddress?: string;
  pickupLocation?: string;
  approvedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  refundAmount?: number;
  negotiationId?: string;
  cancellationPolicy: { refundPct: number; cutoffHours: number };
  createdAt: string;
}

export interface BookingList {
  items: Booking[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RefundPreview {
  tier: "full" | "partial" | "none";
  refundAmount: number;
  explanation: string;
  cancellable: boolean;
}

export interface CreateBookingInput {
  carId: string;
  startDate: string;
  endDate: string;
  paymentMethod: PaymentMethod;
  deliveryRequested?: boolean;
  deliveryAddress?: string;
  pickupLocation?: string;
  negotiationId?: string;
}

/**
 * Note the shape of `CreateBookingInput`: there is no price field. The server
 * computes the amount from the vehicle (or the accepted negotiation) on every
 * request, so the client cannot influence what it is charged.
 */
export const bookingsApi = {
  list: (filters: { status?: BookingStatus; carId?: string; page?: number; pageSize?: number } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<BookingList>(`/api/bookings${qs ? `?${qs}` : ""}`);
  },

  getById: (id: string) => api.get<Booking>(`/api/bookings/${id}`),

  create: (input: CreateBookingInput) => api.post<Booking>("/api/bookings", input),

  approve: (id: string) => api.post<Booking>(`/api/bookings/${id}/approve`),

  reject: (id: string, reason: string) => api.post<Booking>(`/api/bookings/${id}/reject`, { reason }),

  cancel: (id: string, reason: string) => api.post<Booking>(`/api/bookings/${id}/cancel`, { reason }),

  refundPreview: (id: string) => api.get<RefundPreview>(`/api/bookings/${id}/refund-preview`),

  /** Authenticated preview — reflects a negotiated rate when one applies. */
  calculate: (input: {
    carId: string;
    startDate: string;
    endDate: string;
    deliveryRequested?: boolean;
    negotiationId?: string;
  }) => api.post<Omit<PriceQuote, "carId" | "available">>("/api/pricing/calculate", input),
};

/** Human labels and tones for a booking status, shared by every screen. */
export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; tone: "neutral" | "success" | "warning" | "error" | "info" }
> = {
  pending: { label: "En attente de validation", tone: "warning" },
  paid_reserved: { label: "Payée et réservée", tone: "success" },
  approved: { label: "Confirmée", tone: "success" },
  rejected: { label: "Refusée", tone: "error" },
  vehicle_picked_up: { label: "Véhicule récupéré", tone: "info" },
  payout_released: { label: "Versement effectué", tone: "info" },
  completed: { label: "Terminée", tone: "neutral" },
  cancelled: { label: "Annulée", tone: "error" },
};
