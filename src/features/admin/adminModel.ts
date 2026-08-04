import type { AdminAnalytics } from "../../shared/api/admin";

export type AdminTab =
  | "overview"
  | "users"
  | "agencies"
  | "vehicles"
  | "reports"
  | "disputes"
  | "payouts"
  | "settings";

export interface TabDefinition {
  id: AdminTab;
  label: string;
  /** Count of items waiting, shown as a badge. `undefined` = no badge. */
  badge?: number;
}

/**
 * The tab strip, with the "needs attention" counters filled in.
 *
 * The counters are what make a back office usable: an admin opening the
 * dashboard should see where the work is without clicking through eight
 * empty queues. A zero renders no badge rather than a grey "0".
 */
export function buildTabs(analytics: AdminAnalytics | null): TabDefinition[] {
  const q = analytics?.queues;

  return [
    { id: "overview", label: "Vue d'ensemble" },
    { id: "users", label: "Utilisateurs", ...badge(q?.pendingUserDocs) },
    { id: "agencies", label: "Agences", ...badge(q?.pendingAgencyDocs) },
    { id: "vehicles", label: "Véhicules", ...badge(q?.pendingCarDocs) },
    { id: "reports", label: "Signalements", ...badge(q?.openReports) },
    { id: "disputes", label: "Litiges" },
    { id: "payouts", label: "Versements" },
    { id: "settings", label: "Paramètres" },
  ];
}

function badge(count: number | undefined): { badge?: number } {
  return count && count > 0 ? { badge: count } : {};
}

export interface DecisionDraft {
  decision: "approve" | "reject";
  reason: string;
}

/**
 * Client-side mirror of the server's rule that a rejection must be
 * explained. Checked here so the reviewer is told before the round trip,
 * and on the server because the client is not the authority.
 */
export function validateDecision(draft: DecisionDraft): string | null {
  if (draft.decision === "reject" && draft.reason.trim().length < 5) {
    return "Indiquez le motif du refus : il est transmis à l'utilisateur.";
  }
  if (draft.reason.trim().length > 500) {
    return "Le motif ne peut pas dépasser 500 caractères.";
  }
  return null;
}

/** Same rule for a suspension, which always needs a reason. */
export function validateSuspension(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 5) return "Indiquez un motif de suspension d'au moins 5 caractères.";
  if (trimmed.length > 500) return "Le motif ne peut pas dépasser 500 caractères.";
  return null;
}

/**
 * Validates a commission rate before sending it.
 *
 * The upper bound matches the server's: above 50% the agency keeps less
 * than half of what the renter paid, which is far more likely to be a typo
 * (95 for 9.5) than an intent.
 */
export function validateCommission(value: string): { error: string | null; pct: number } {
  const pct = Number(value.replace(",", "."));
  if (value.trim() === "" || !Number.isFinite(pct)) {
    return { error: "Entrez un pourcentage.", pct: 0 };
  }
  if (pct < 0) return { error: "La commission ne peut pas être négative.", pct };
  if (pct > 50) return { error: "La commission ne peut pas dépasser 50 %.", pct };
  return { error: null, pct };
}

/**
 * A short human label for an audit action slug.
 *
 * Unknown slugs fall through to the slug itself rather than to "Action
 * inconnue" — a log line that shows `feed.hide` is still readable, one that
 * shows "unknown" has lost the only information it had.
 */
const ACTION_LABELS: Record<string, string> = {
  "user.documents.approve": "Documents validés",
  "user.documents.reject": "Documents refusés",
  "user.suspend": "Compte suspendu",
  "user.reinstate": "Compte rétabli",
  "user.delete": "Compte supprimé",
  "agency.documents.approve": "Agence validée",
  "agency.documents.reject": "Agence refusée",
  "car.documents.approve": "Véhicule validé",
  "car.documents.reject": "Véhicule refusé",
  "car.archive": "Annonce archivée",
  "car.publish": "Annonce publiée",
  "car.delete": "Véhicule supprimé",
  "feed.hide": "Publication masquée",
  "feed.restore": "Publication rétablie",
  "report.reviewing": "Signalement pris en charge",
  "report.resolved": "Signalement résolu",
  "report.dismissed": "Signalement classé",
  "settings.commission": "Commission modifiée",
  "staff.create": "Administrateur créé",
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export const REPORT_REASON_LABELS: Record<string, string> = {
  spam: "Spam",
  harassment: "Harcèlement",
  fraud: "Fraude",
  inappropriate_content: "Contenu inapproprié",
  other: "Autre",
};

/**
 * Splits revenue into the two numbers that behave differently.
 *
 * "Encaissé" is commission on payouts already released — money the platform
 * has. "En attente" is commission on holds still in escrow — money it will
 * have if nothing is reversed. Showing only the total invites planning
 * against funds that could still go back to a renter.
 */
export function revenueBreakdown(analytics: AdminAnalytics | null) {
  const revenue = analytics?.revenue;
  return {
    gmv: revenue?.gmv ?? 0,
    banked: revenue?.releasedCommission ?? 0,
    held: revenue?.pendingCommission ?? 0,
    reversed: revenue?.reversedAmount ?? 0,
    agencyNet: revenue?.agencyNet ?? 0,
  };
}
