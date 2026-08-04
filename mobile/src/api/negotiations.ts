import type { ApiClient } from "./client";

export type NegotiationStatus = "open" | "accepted" | "declined" | "converted";

export interface HistoryEntry {
  price: number;
  offeredBy: "renter" | "agency";
  timestamp: string;
  message?: string;
}

export interface Negotiation {
  id: string;
  carId: string;
  carMake: string;
  carModel: string;
  carImage: string;
  agencyId: string;
  agencyName: string;
  renterId: string;
  renterName: string;
  initialPrice: number;
  offeredPrice: number;
  currentOfferBy: "renter" | "agency";
  status: NegotiationStatus;
  roundCount: number;
  roundsRemaining: number;
  expiresAt?: string;
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
  /** Agency view only — never present for a renter. */
  minPrice?: number;
}

export interface Message {
  id: string;
  negotiationId: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentUrl?: string;
  isSystem: boolean;
  readAt?: string;
  createdAt: string;
}

export function createNegotiationsApi(client: ApiClient) {
  return {
    list: (filters: { status?: NegotiationStatus; page?: number } = {}) => {
      const parts = Object.entries(filters)
        .filter(([, v]) => v !== undefined && String(v) !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      return client.get<{ items: Negotiation[]; total: number }>(
        `/api/negotiations${parts.length ? `?${parts.join("&")}` : ""}`
      );
    },

    getById: (id: string) => client.get<Negotiation>(`/api/negotiations/${id}`),

    open: (input: { carId: string; offeredPrice: number; message?: string }) =>
      client.post<Negotiation>("/api/negotiations", input),

    counter: (id: string, input: { offeredPrice: number; message?: string }) =>
      client.post<Negotiation>(`/api/negotiations/${id}/counter`, input),

    respond: (
      id: string,
      input: { action: "accept" | "counter" | "decline"; counterPrice?: number; message?: string }
    ) => client.post<Negotiation>(`/api/negotiations/${id}/respond`, input),

    withdraw: (id: string) => client.post<Negotiation>(`/api/negotiations/${id}/withdraw`),

    messages: (negotiationId: string) => client.get<Message[]>(`/api/messages/${negotiationId}`),

    send: (negotiationId: string, input: { text?: string; attachmentUrl?: string }) =>
      client.post<Message>(`/api/messages/${negotiationId}`, input),

    block: (userId: string, reason?: string) =>
      client.post<{ blocked: boolean }>("/api/moderation/blocks", { userId, reason }),

    report: (input: {
      reason: "spam" | "harassment" | "fraud" | "inappropriate_content" | "other";
      details?: string;
      reportedUserId?: string;
      negotiationId?: string;
    }) => client.post<{ id: string }>("/api/moderation/reports", input),
  };
}

export type NegotiationsApi = ReturnType<typeof createNegotiationsApi>;

export const NEGOTIATION_STATUS_LABELS: Record<NegotiationStatus, string> = {
  open: "En cours",
  accepted: "Acceptée",
  declined: "Refusée",
  converted: "Réservée",
};

/**
 * Whether this side may make the next offer.
 *
 * Ownership of the turn alternates: after the renter offers it is the
 * agency's move, and vice versa. Getting this wrong would let one side spam
 * offers, which is exactly what the round cap exists to prevent.
 */
export function canOffer(
  negotiation: Pick<Negotiation, "status" | "currentOfferBy" | "roundsRemaining">,
  viewer: "renter" | "agency"
): boolean {
  if (negotiation.status !== "open") return false;
  if (negotiation.roundsRemaining <= 0) return false;
  return negotiation.currentOfferBy !== viewer;
}

/** Whether the agency is being asked to accept or decline right now. */
export function canDecide(
  negotiation: Pick<Negotiation, "status" | "currentOfferBy">,
  viewer: "renter" | "agency"
): boolean {
  return viewer === "agency" && negotiation.status === "open" && negotiation.currentOfferBy === "renter";
}

/** A short, side-aware description of where the negotiation stands. */
export function turnLabel(
  negotiation: Pick<Negotiation, "status" | "currentOfferBy">,
  viewer: "renter" | "agency"
): string {
  if (negotiation.status !== "open") return NEGOTIATION_STATUS_LABELS[negotiation.status];
  return negotiation.currentOfferBy !== viewer ? "À vous de répondre" : "En attente de réponse";
}
