import type { ApiClient } from "./client";

export type AccountStatus = "pending" | "verified" | "rejected" | "suspended";
export type DocumentStatus = "unuploaded" | "pending" | "verified" | "rejected";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "renter" | "agency" | "admin" | "superadmin";
  status: AccountStatus;
  verified: boolean;
  suspendedReason?: string;
  createdAt: string;
  documents: {
    cinFront?: string;
    cinBack?: string;
    licenseFront?: string;
    licenseBack?: string;
    status: DocumentStatus;
    rejectionReason?: string;
  };
}

export interface AdminAgency {
  id: string;
  name: string;
  city: string;
  status: AccountStatus;
  verified: boolean;
  carCount: number;
  bookingCount: number;
  documents: { status: DocumentStatus; rejectionReason?: string };
}

export interface AdminCar {
  id: string;
  make: string;
  model: string;
  year: number;
  city: string;
  agencyName: string;
  status: "draft" | "published" | "archived";
  documents: { status: DocumentStatus; rejectionReason?: string };
}

export interface AdminReport {
  id: string;
  reason: string;
  details?: string;
  status: ReportStatus;
  createdAt: string;
  reporter: { id: string; name: string } | null;
  reportedUser: { id: string; name: string } | null;
  car: { id: string; make: string; model: string } | null;
}

export interface AdminQueues {
  pendingUserDocs: number;
  pendingAgencyDocs: number;
  pendingCarDocs: number;
  openReports: number;
}

export interface AdminAnalytics {
  queues: AdminQueues;
  revenue: {
    gmv: number;
    commission: number;
    agencyNet: number;
    pendingCommission: number;
    releasedCommission: number;
    reversedAmount: number;
    bookingsCounted: number;
  };
  cancellationRate: number;
  commission: { pct: number; source: "database" | "environment" };
  accounts: { roles: Record<string, number>; agencies: number };
}

export interface DocumentDecision {
  decision: "approve" | "reject";
  reason?: string;
}

function query(filters: Record<string, string | number | undefined>): string {
  const parts = Object.entries(filters)
    .filter(([, v]) => v !== undefined && String(v) !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export function createAdminApi(client: ApiClient) {
  return {
    analytics: () => client.get<AdminAnalytics>("/api/admin/analytics"),

    listUsers: (filters: { docStatus?: DocumentStatus; status?: AccountStatus; q?: string } = {}) =>
      client.get<Paged<AdminUser>>(`/api/admin/users${query(filters)}`),

    reviewUserDocuments: (id: string, decision: DocumentDecision) =>
      client.post<AdminUser>(`/api/admin/users/${id}/documents`, decision),

    suspendUser: (id: string, reason: string) =>
      client.post<AdminUser>(`/api/admin/users/${id}/suspend`, { reason }),

    reinstateUser: (id: string) => client.post<AdminUser>(`/api/admin/users/${id}/reinstate`, {}),

    listAgencies: (filters: { docStatus?: DocumentStatus } = {}) =>
      client.get<Paged<AdminAgency>>(`/api/admin/agencies${query(filters)}`),

    reviewAgencyDocuments: (id: string, decision: DocumentDecision) =>
      client.post<AdminAgency>(`/api/admin/agencies/${id}/documents`, decision),

    listCars: (filters: { docStatus?: DocumentStatus } = {}) =>
      client.get<Paged<AdminCar>>(`/api/admin/cars${query(filters)}`),

    reviewCarDocuments: (id: string, decision: DocumentDecision) =>
      client.post<AdminCar>(`/api/admin/cars/${id}/documents`, decision),

    listReports: (filters: { status?: ReportStatus } = {}) =>
      client.get<Paged<AdminReport>>(`/api/admin/reports${query(filters)}`),

    resolveReport: (id: string, status: "reviewing" | "resolved" | "dismissed", note?: string) =>
      client.post<AdminReport>(`/api/admin/reports/${id}/resolve`, {
        status,
        ...(note ? { note } : {}),
      }),
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/**
 * Total number of items waiting across every queue.
 *
 * Used for the badge on the admin entry point. Kept as a function rather
 * than summed inline so it stays one definition shared by the badge and the
 * screen header, and so it can't drift when a queue is added.
 */
export function totalPending(queues: AdminQueues | undefined): number {
  if (!queues) return 0;
  return (
    queues.pendingUserDocs + queues.pendingAgencyDocs + queues.pendingCarDocs + queues.openReports
  );
}

/**
 * Removes a row that has just been decided.
 *
 * The queues are filtered to "pending", so an item that has been approved
 * or refused no longer belongs. Leaving it on screen is how a reviewer ends
 * up ruling on the same document twice.
 */
export function dropDecided<T extends { id: string }>(items: readonly T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

/**
 * Whether a reason is acceptable for the action being taken.
 *
 * Mirrors the server: a rejection or a suspension must be explained,
 * an approval needs nothing. Returns the message to show, or null.
 */
export function validateReason(
  action: "approve" | "reject" | "suspend",
  reason: string
): string | null {
  if (action === "approve") return null;
  const trimmed = reason.trim();
  if (trimmed.length < 5) return "Indiquez un motif d'au moins 5 caractères.";
  if (trimmed.length > 500) return "Le motif ne peut pas dépasser 500 caractères.";
  return null;
}
