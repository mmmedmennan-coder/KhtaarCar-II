import type { AccountStatus, DocumentStatus, Role } from "@prisma/client";

/**
 * Pure authorization and state-transition rules for the back office.
 *
 * Kept free of Prisma and Express so every rule below is directly testable,
 * and so there is exactly one place that answers "may this admin do this?".
 * The service layer calls these; it never re-implements them inline.
 */

export interface Actor {
  id: string;
  role: Role;
}

export interface Target {
  id: string;
  role: Role;
}

export interface Decision {
  allowed: boolean;
  reason?: string;
}

const ALLOW: Decision = { allowed: true };

function deny(reason: string): Decision {
  return { allowed: false, reason };
}

/** True for the two roles that can reach the back office at all. */
export function isStaff(role: Role): boolean {
  return role === "admin" || role === "superadmin";
}

/**
 * Whether `actor` may take a moderation action against `target`.
 *
 * Three rules, in order of precedence:
 *
 *  1. Nobody acts on themselves. An admin suspending or deleting their own
 *     account is either a mistake or an attempt to erase a trail.
 *  2. Superadmins are untouchable through the API. Managing them is an
 *     out-of-band operation — otherwise a single compromised superadmin
 *     session can lock every other one out.
 *  3. Only a superadmin may act on an admin. A plain admin moderates
 *     renters and agencies, not their own colleagues.
 */
export function canModerate(actor: Actor, target: Target): Decision {
  if (!isStaff(actor.role)) {
    return deny("Réservé à l'administration.");
  }
  if (actor.id === target.id) {
    return deny("Vous ne pouvez pas appliquer cette action à votre propre compte.");
  }
  if (target.role === "superadmin") {
    return deny("Un compte super-administrateur ne peut pas être modifié depuis l'interface.");
  }
  if (target.role === "admin" && actor.role !== "superadmin") {
    return deny("Seul un super-administrateur peut agir sur un compte administrateur.");
  }
  return ALLOW;
}

/**
 * Creating staff accounts is a privilege-escalation path: an account that
 * can mint admins can mint itself a second, unaudited identity. Restricted
 * to superadmins, who are themselves not creatable here.
 */
export function canCreateStaff(actor: Actor): Decision {
  if (actor.role !== "superadmin") {
    return deny("Seul un super-administrateur peut créer un compte d'administration.");
  }
  return ALLOW;
}

/** Changing what the platform takes from every booking is superadmin-only. */
export function canChangeCommission(actor: Actor): Decision {
  if (actor.role !== "superadmin") {
    return deny("Seul un super-administrateur peut modifier la commission.");
  }
  return ALLOW;
}

/* ------------------------------------------------ document review states */

export type ReviewDecision = "approve" | "reject";

export interface DocumentOutcome {
  docStatus: DocumentStatus;
  /** Account lifecycle state implied by the decision. */
  accountStatus: AccountStatus;
  verified: boolean;
  rejectionReason: string | null;
}

/**
 * The account state implied by an admin's verdict on a set of documents.
 *
 * A rejection carries its reason all the way to the user: the previous
 * implementation wrote nothing to `docRejectionReason`, so a rejected user
 * was told their papers were "non-conforming" with no way to find out why
 * and no way to fix it.
 *
 * Rejecting sets the account back to `rejected`, not `suspended` — the
 * account is intact, the paperwork is not, and re-uploading puts it back
 * into `pending` for another look.
 */
export function resolveDocumentDecision(
  decision: ReviewDecision,
  reason?: string
): DocumentOutcome {
  if (decision === "approve") {
    return {
      docStatus: "verified",
      accountStatus: "verified",
      verified: true,
      rejectionReason: null,
    };
  }
  return {
    docStatus: "rejected",
    accountStatus: "rejected",
    verified: false,
    rejectionReason: reason?.trim() || "Documents non conformes.",
  };
}

/**
 * Whether a set of documents is in a state an admin can rule on.
 *
 * Reviewing documents nobody has uploaded yet would write a rejection
 * reason against an empty folder, and re-approving something already
 * approved silently re-notifies the user.
 */
export function canReviewDocuments(current: DocumentStatus, decision: ReviewDecision): Decision {
  if (current === "unuploaded") {
    return deny("Aucun document n'a encore été déposé.");
  }
  if (current === "verified" && decision === "approve") {
    return deny("Ces documents sont déjà validés.");
  }
  if (current === "rejected" && decision === "reject") {
    return deny("Ces documents sont déjà refusés.");
  }
  return ALLOW;
}

/* ------------------------------------------------------------ suspension */

/** Suspending an already-suspended account is a no-op worth refusing. */
export function canSuspend(current: AccountStatus): Decision {
  if (current === "suspended") {
    return deny("Ce compte est déjà suspendu.");
  }
  return ALLOW;
}

export function canReinstate(current: AccountStatus): Decision {
  if (current !== "suspended") {
    return deny("Ce compte n'est pas suspendu.");
  }
  return ALLOW;
}

/**
 * Where a reinstated account lands.
 *
 * Lifting a suspension must not hand back privileges the documents never
 * earned: an account whose papers were never verified goes back to
 * `pending`, not straight to `verified`.
 */
export function statusAfterReinstate(docStatus: DocumentStatus): AccountStatus {
  if (docStatus === "verified") return "verified";
  if (docStatus === "rejected") return "rejected";
  return "pending";
}

/* --------------------------------------------------------------- reports */

export type ReportResolution = "reviewing" | "resolved" | "dismissed";

/**
 * A report that has already been closed stays closed. Reopening it would
 * lose the resolution note and the identity of whoever closed it.
 */
export function canResolveReport(current: "open" | "reviewing" | "resolved" | "dismissed"): Decision {
  if (current === "resolved" || current === "dismissed") {
    return deny("Ce signalement est déjà clos.");
  }
  return ALLOW;
}

/* ------------------------------------------------------------- deletions */

/**
 * Whether an account can be erased outright.
 *
 * Deleting a user with rental history would cascade away, or orphan, the
 * bookings, payouts and reviews that the other party to those rentals still
 * depends on — and the previous implementation attempted exactly that,
 * failing with a raw foreign-key error when it hit one. Suspension is the
 * correct tool for an account with history; deletion is reserved for the
 * accounts that never did anything.
 */
export function canDeleteAccount(counts: { bookings: number; reviews: number }): Decision {
  if (counts.bookings > 0 || counts.reviews > 0) {
    return deny(
      "Ce compte a un historique de locations. Suspendez-le plutôt que de le supprimer."
    );
  }
  return ALLOW;
}

/** Same reasoning for a listing: a vehicle that has been rented is archived. */
export function canDeleteCar(counts: { bookings: number }): Decision {
  if (counts.bookings > 0) {
    return deny("Ce véhicule a un historique de réservations. Archivez-le plutôt.");
  }
  return ALLOW;
}

/* ------------------------------------------------------------ commission */

export const COMMISSION_KEY = "platform.commissionPct";

/**
 * Guards the commission rate before it reaches the database.
 *
 * The bound is deliberately lower than "anything the number type allows":
 * a rate above 50% would leave agencies with less than half of what the
 * renter paid, and a typo of `95` instead of `9.5` must not be storable.
 */
export function normaliseCommission(pct: number): number {
  if (!Number.isFinite(pct)) {
    throw new RangeError("Commission invalide.");
  }
  const clamped = Math.min(50, Math.max(0, pct));
  // Two decimals: a rate is quoted like 12.5%, never 12.4999999998%.
  return Math.round(clamped * 100) / 100;
}
