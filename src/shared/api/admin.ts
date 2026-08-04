import { api } from "./client";
import type { AccountStatus, DocumentStatus, Role } from "../../../shared/types";

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: Role;
  agencyId?: string;
  agencyName?: string;
  verified: boolean;
  status: AccountStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  updatedAt: string;
  suspendedReason?: string;
  ratingAvg: number;
  ratingCount: number;
  documents: {
    cinFront?: string;
    cinBack?: string;
    licenseFront?: string;
    licenseBack?: string;
    status: DocumentStatus;
    rejectionReason?: string;
  };
}

export interface AdminUserDetail extends AdminUser {
  footprint: { bookings: number; reviews: number };
  activeSessions: number;
}

export interface AdminAgency {
  id: string;
  name: string;
  phone: string;
  city: string;
  verified: boolean;
  status: AccountStatus;
  rating: number;
  totalReviews: number;
  logoUrl?: string;
  createdAt: string;
  carCount: number;
  bookingCount: number;
  documents: {
    registreCommerce?: string;
    taxId?: string;
    rcDocUrl?: string;
    taxDocUrl?: string;
    insuranceDocUrl?: string;
    status: DocumentStatus;
    rejectionReason?: string;
  };
}

export interface AdminCar {
  id: string;
  make: string;
  model: string;
  year: number;
  city: string;
  plate?: string;
  status: "draft" | "published" | "archived";
  basePrice: number;
  imageUrl: string;
  agencyId: string;
  agencyName: string;
  createdAt: string;
  documents: {
    registration?: string;
    insurance?: string;
    ownership?: string;
    status: DocumentStatus;
    rejectionReason?: string;
  };
}

export type ReportReason = "spam" | "harassment" | "fraud" | "inappropriate_content" | "other";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export interface AdminReport {
  id: string;
  reporterId: string;
  reportedUserId?: string;
  carId?: string;
  negotiationId?: string;
  reason: ReportReason;
  details?: string;
  status: ReportStatus;
  resolutionNote?: string;
  resolvedById?: string;
  resolvedAt?: string;
  createdAt: string;
  reporter: { id: string; name: string; email: string; role: Role; status: AccountStatus } | null;
  reportedUser: {
    id: string;
    name: string;
    email: string;
    role: Role;
    status: AccountStatus;
  } | null;
  car: { id: string; make: string; model: string; agencyId: string } | null;
}

export interface AdminDispute {
  id: string;
  status: string;
  paymentStatus: string;
  totalPrice: number;
  startDate: string;
  endDate: string;
  escrowReleaseTime?: string;
  pickupConfirmedAt?: string;
  renter: { id: string; name: string; email: string };
  agency: { id: string; name: string };
  car: { id: string; make: string; model: string };
  payout: { id: string; status: string; grossAmount: number; netAmount: number } | null;
}

export interface AdminPayout {
  id: string;
  bookingId: string;
  agencyId: string;
  agencyName: string;
  grossAmount: number;
  commissionPct: number;
  commissionAmount: number;
  netAmount: number;
  status: "pending" | "released" | "failed" | "reversed";
  autoReleased: boolean;
  releasedAt?: string;
  releasedById?: string;
  notes?: string;
  createdAt: string;
}

export interface StatusBucket {
  count: number;
  amount: number;
}

export interface AdminAnalytics {
  range: { from?: string; to?: string };
  accounts: {
    roles: Record<string, number>;
    statuses: Record<string, number>;
    pendingDocs: number;
    agencies: number;
    pendingAgencyDocs: number;
    pendingCarDocs: number;
    openReports: number;
  };
  bookings: Record<string, StatusBucket>;
  cancellationRate: number;
  revenue: {
    gmv: number;
    commission: number;
    agencyNet: number;
    pendingCommission: number;
    releasedCommission: number;
    reversedAmount: number;
    bookingsCounted: number;
  };
  payoutsByStatus: Array<{
    status: string;
    count: number;
    gross: number;
    commission: number;
    net: number;
  }>;
  topAgencies: Array<{
    agencyId: string;
    name: string;
    city: string;
    rating: number;
    bookings: number;
    gross: number;
    commission: number;
  }>;
  commission: {
    pct: number;
    source: "database" | "environment";
    updatedAt?: string;
    updatedById?: string;
  };
  queues: {
    pendingUserDocs: number;
    pendingAgencyDocs: number;
    pendingCarDocs: number;
    openReports: number;
  };
}

export interface AuditEntry {
  id: string;
  actorId: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  metadata?: unknown;
  createdAt: string;
}

export interface DocumentDecision {
  decision: "approve" | "reject";
  reason?: string;
}

/** Drops empty filter values so `?status=` never reaches the API. */
function qs(filters: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && String(value) !== "") params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export const adminApi = {
  /* ------------------------------------------------------------- users */

  listUsers: (
    filters: {
      role?: Role;
      status?: AccountStatus;
      docStatus?: DocumentStatus;
      q?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ) => api.get<Paged<AdminUser>>(`/api/admin/users${qs(filters)}`),

  getUser: (id: string) => api.get<AdminUserDetail>(`/api/admin/users/${id}`),

  reviewUserDocuments: (id: string, decision: DocumentDecision) =>
    api.post<AdminUser>(`/api/admin/users/${id}/documents`, decision),

  suspendUser: (id: string, reason: string) =>
    api.post<AdminUser>(`/api/admin/users/${id}/suspend`, { reason }),

  reinstateUser: (id: string, note?: string) =>
    api.post<AdminUser>(`/api/admin/users/${id}/reinstate`, note ? { note } : {}),

  deleteUser: (id: string) => api.delete<{ deleted: boolean; id: string }>(`/api/admin/users/${id}`),

  /* ---------------------------------------------------------- agencies */

  listAgencies: (
    filters: {
      status?: AccountStatus;
      docStatus?: DocumentStatus;
      q?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ) => api.get<Paged<AdminAgency>>(`/api/admin/agencies${qs(filters)}`),

  reviewAgencyDocuments: (id: string, decision: DocumentDecision) =>
    api.post<AdminAgency & { archivedListings: number }>(
      `/api/admin/agencies/${id}/documents`,
      decision
    ),

  /* ---------------------------------------------------------- vehicles */

  listCars: (
    filters: {
      docStatus?: DocumentStatus;
      agencyId?: string;
      q?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ) => api.get<Paged<AdminCar>>(`/api/admin/cars${qs(filters)}`),

  reviewCarDocuments: (id: string, decision: DocumentDecision) =>
    api.post<AdminCar>(`/api/admin/cars/${id}/documents`, decision),

  moderateCar: (id: string, action: "archive" | "publish", reason?: string) =>
    api.post<AdminCar>(`/api/admin/cars/${id}/moderate`, { action, ...(reason ? { reason } : {}) }),

  deleteCar: (id: string) => api.delete<{ deleted: boolean; id: string }>(`/api/admin/cars/${id}`),

  /* -------------------------------------------------------- moderation */

  listReports: (filters: { status?: ReportStatus; page?: number; pageSize?: number } = {}) =>
    api.get<Paged<AdminReport>>(`/api/admin/reports${qs(filters)}`),

  resolveReport: (id: string, status: "reviewing" | "resolved" | "dismissed", note?: string) =>
    api.post<AdminReport>(`/api/admin/reports/${id}/resolve`, {
      status,
      ...(note ? { note } : {}),
    }),

  moderatePost: (id: string, action: "hide" | "restore", reason: string) =>
    api.post<{ id: string; published: boolean }>(`/api/admin/feed/${id}/moderate`, {
      action,
      reason,
    }),

  /* ------------------------------------------------------------- money */

  listDisputes: (filters: { page?: number; pageSize?: number } = {}) =>
    api.get<Paged<AdminDispute>>(`/api/admin/disputes${qs(filters)}`),

  listPayouts: (
    filters: {
      status?: "pending" | "released" | "failed" | "reversed";
      page?: number;
      pageSize?: number;
    } = {}
  ) => api.get<Paged<AdminPayout>>(`/api/admin/payouts${qs(filters)}`),

  /* --------------------------------------------------------- analytics */

  analytics: (range: { from?: string; to?: string } = {}) =>
    api.get<AdminAnalytics>(`/api/admin/analytics${qs(range)}`),

  audit: (filters: { targetId?: string; action?: string; page?: number; pageSize?: number } = {}) =>
    api.get<Paged<AuditEntry>>(`/api/admin/audit${qs(filters)}`),

  /* ---------------------------------------------------------- settings */

  getCommission: () =>
    api.get<{ pct: number; source: "database" | "environment"; updatedAt?: string }>(
      "/api/admin/settings/commission"
    ),

  setCommission: (commissionPct: number, reason?: string) =>
    api.put<{ commissionPct: number; previousPct: number }>("/api/admin/settings/commission", {
      commissionPct,
      ...(reason ? { reason } : {}),
    }),

  createStaff: (input: {
    name: string;
    email: string;
    phone: string;
    temporaryPassword: string;
  }) => api.post<AdminUser>("/api/admin/staff", input),
};

/* ------------------------------------------------------------- helpers */

/**
 * Applies a decision to a row in place of a refetch.
 *
 * Reviewing a queue means working down a list; refetching after every
 * verdict would re-sort under the reviewer's cursor. Split out so the
 * transition is testable on its own.
 */
export function applyDecisionToList<T extends { id: string }>(
  items: readonly T[],
  updated: T
): T[] {
  return items.map((item) => (item.id === updated.id ? updated : item));
}

/**
 * Removes a row that no longer belongs in the queue it was shown in.
 *
 * A "pending documents" queue that keeps showing an item just approved
 * invites a second click on something already decided.
 */
export function dropFromQueue<T extends { id: string }>(items: readonly T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

/** Tone for a status pill. One mapping, so the colours never disagree. */
export function statusTone(
  status: AccountStatus | DocumentStatus | ReportStatus
): "success" | "warning" | "error" | "neutral" | "info" {
  switch (status) {
    case "verified":
    case "resolved":
      return "success";
    case "pending":
    case "reviewing":
      return "warning";
    case "rejected":
    case "suspended":
      return "error";
    case "open":
      return "info";
    default:
      return "neutral";
  }
}
