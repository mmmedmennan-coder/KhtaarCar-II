import type { ApiClient } from "./client";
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
  rejectionReason?: string;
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

export function createBookingsApi(client: ApiClient) {
  return {
    list: (filters: { status?: BookingStatus; page?: number; pageSize?: number } = {}) => {
      const parts = Object.entries(filters)
        .filter(([, v]) => v !== undefined && String(v) !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      return client.get<BookingList>(`/api/bookings${parts.length ? `?${parts.join("&")}` : ""}`);
    },

    getById: (id: string) => client.get<Booking>(`/api/bookings/${id}`),

    create: (input: CreateBookingInput) => client.post<Booking>("/api/bookings", input),

    approve: (id: string) => client.post<Booking>(`/api/bookings/${id}/approve`),

    reject: (id: string, reason: string) =>
      client.post<Booking>(`/api/bookings/${id}/reject`, { reason }),

    cancel: (id: string, reason: string) =>
      client.post<Booking>(`/api/bookings/${id}/cancel`, { reason }),

    refundPreview: (id: string) => client.get<RefundPreview>(`/api/bookings/${id}/refund-preview`),

    calculate: (input: {
      carId: string;
      startDate: string;
      endDate: string;
      deliveryRequested?: boolean;
      negotiationId?: string;
    }) => client.post<Omit<PriceQuote, "carId" | "available">>("/api/pricing/calculate", input),
  };
}

export type BookingsApi = ReturnType<typeof createBookingsApi>;

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: "En attente de validation",
  paid_reserved: "Payée et réservée",
  approved: "Confirmée",
  rejected: "Refusée",
  vehicle_picked_up: "Véhicule récupéré",
  payout_released: "Versement effectué",
  completed: "Terminée",
  cancelled: "Annulée",
};

/** Statuses a user may still act on. Kept here so both clients agree. */
export function isActionable(status: BookingStatus): boolean {
  return ["pending", "paid_reserved", "approved"].includes(status);
}
