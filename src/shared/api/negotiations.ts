import { api } from "./client";

export type NegotiationStatus = "open" | "accepted" | "declined" | "converted";

export interface HistoryEntry {
  price: number;
  offeredBy: "renter" | "agency";
  timestamp: string;
  message?: string;
}

/**
 * The renter's view of a negotiation.
 *
 * `minPrice` is deliberately absent: the agency's floor is the whole of its
 * bargaining position and the server never sends it to a renter. The agency
 * receives `AgencyNegotiation`, which carries it.
 */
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
}

export interface AgencyNegotiation extends Negotiation {
  minPrice: number;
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

export interface NegotiationList {
  items: Negotiation[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type ReportReason = "spam" | "harassment" | "fraud" | "inappropriate_content" | "other";

export const negotiationsApi = {
  list: (filters: { status?: NegotiationStatus; carId?: string; page?: number } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && String(value) !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<NegotiationList>(`/api/negotiations${qs ? `?${qs}` : ""}`);
  },

  getById: (id: string) => api.get<Negotiation | AgencyNegotiation>(`/api/negotiations/${id}`),

  open: (input: { carId: string; offeredPrice: number; message?: string }) =>
    api.post<Negotiation>("/api/negotiations", input),

  /** Renter-side: improve the offer. */
  counter: (id: string, input: { offeredPrice: number; message?: string }) =>
    api.post<Negotiation>(`/api/negotiations/${id}/counter`, input),

  /** Agency-side: accept, counter or decline by hand. */
  respond: (
    id: string,
    input: { action: "accept" | "counter" | "decline"; counterPrice?: number; message?: string }
  ) => api.post<AgencyNegotiation>(`/api/negotiations/${id}/respond`, input),

  withdraw: (id: string) => api.post<Negotiation>(`/api/negotiations/${id}/withdraw`),

  messages: (negotiationId: string) => api.get<Message[]>(`/api/messages/${negotiationId}`),

  unread: (negotiationId: string) =>
    api.get<{ unread: number }>(`/api/messages/${negotiationId}/unread`),

  send: (negotiationId: string, input: { text?: string; attachmentUrl?: string }) =>
    api.post<Message>(`/api/messages/${negotiationId}`, input),

  block: (userId: string, reason?: string) =>
    api.post<{ blocked: boolean }>("/api/moderation/blocks", { userId, reason }),

  unblock: (userId: string) => api.delete<{ blocked: boolean }>(`/api/moderation/blocks/${userId}`),

  report: (input: {
    reason: ReportReason;
    details?: string;
    reportedUserId?: string;
    carId?: string;
    negotiationId?: string;
  }) => api.post<{ id: string; status: string }>("/api/moderation/reports", input),
};

export const NEGOTIATION_STATUS_META: Record<
  NegotiationStatus,
  { label: string; tone: "neutral" | "success" | "warning" | "error" | "info" }
> = {
  open: { label: "En cours", tone: "warning" },
  accepted: { label: "Acceptée", tone: "success" },
  declined: { label: "Refusée", tone: "error" },
  converted: { label: "Réservée", tone: "info" },
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: "Spam",
  harassment: "Harcèlement",
  fraud: "Fraude",
  inappropriate_content: "Contenu inapproprié",
  other: "Autre",
};

/** Whose turn it is, phrased for whichever side is looking. */
export function turnLabel(negotiation: Negotiation, viewer: "renter" | "agency"): string {
  if (negotiation.status !== "open") return NEGOTIATION_STATUS_META[negotiation.status].label;
  const mine = negotiation.currentOfferBy !== viewer;
  return mine ? "À vous de répondre" : "En attente de réponse";
}
