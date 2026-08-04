import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState, ErrorState } from "../../shared/components/ui/EmptyState";
import { Input } from "../../shared/components/ui/Input";
import { Select, Textarea } from "../../shared/components/ui/Select";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import { ApiError } from "../../shared/api/client";
import {
  adminApi,
  applyDecisionToList,
  statusTone,
  type AdminAgency,
  type AdminAnalytics,
  type AdminCar,
  type AdminDispute,
  type AdminPayout,
  type AdminReport,
  type AdminUser,
} from "../../shared/api/admin";
import { formatMAD } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";
import {
  buildTabs,
  REPORT_REASON_LABELS,
  revenueBreakdown,
  validateCommission,
  validateSuspension,
  type AdminTab,
  type DecisionDraft,
} from "./adminModel";
import { DecisionModal } from "./DecisionModal";

type DecisionTarget =
  | { kind: "user"; id: string; label: string }
  | { kind: "agency"; id: string; label: string }
  | { kind: "car"; id: string; label: string };

/**
 * The platform back office.
 *
 * Structured as queues rather than as tables: every tab answers "what is
 * waiting for me here", and acting on a row updates it in place instead of
 * refetching, so a reviewer working down a list never loses their position.
 */
export function AdminDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSuperadmin = user?.role === "superadmin";

  const loadAnalytics = useCallback(async () => {
    try {
      setAnalytics(await adminApi.analytics());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger le tableau de bord.");
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const tabs = buildTabs(analytics);

  if (error && !analytics) {
    return <ErrorState description={error} onRetry={() => void loadAnalytics()} />;
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
            Administration
          </h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {isSuperadmin ? "Super-administrateur" : "Administrateur"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadAnalytics()}>
          Actualiser
        </Button>
      </header>

      <nav aria-label="Sections d'administration" className="flex flex-wrap gap-1">
        {tabs.map((definition) => (
          <button
            key={definition.id}
            type="button"
            role="tab"
            aria-selected={tab === definition.id}
            onClick={() => setTab(definition.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              tab === definition.id
                ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
            )}
          >
            {definition.label}
            {definition.badge !== undefined && (
              <span className="rounded-full bg-red-500 px-1.5 text-xs font-semibold text-white">
                {definition.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      {tab === "overview" && <OverviewTab analytics={analytics} />}
      {tab === "users" && <UsersTab onChanged={loadAnalytics} toast={toast} />}
      {tab === "agencies" && <AgenciesTab onChanged={loadAnalytics} toast={toast} />}
      {tab === "vehicles" && <VehiclesTab onChanged={loadAnalytics} toast={toast} />}
      {tab === "reports" && <ReportsTab onChanged={loadAnalytics} toast={toast} />}
      {tab === "disputes" && <DisputesTab />}
      {tab === "payouts" && <PayoutsTab />}
      {tab === "settings" && (
        <SettingsTab
          analytics={analytics}
          isSuperadmin={isSuperadmin}
          onChanged={loadAnalytics}
          toast={toast}
        />
      )}
    </section>
  );
}

/* ------------------------------------------------------------- overview */

function OverviewTab({ analytics }: { analytics: AdminAnalytics | null }) {
  if (!analytics) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }

  const revenue = revenueBreakdown(analytics);
  const totalUsers = Object.values(analytics.accounts.roles).reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Volume total (GMV)" value={formatMAD(revenue.gmv)} />
        <Stat
          label="Commission encaissée"
          value={formatMAD(revenue.banked)}
          hint={`${formatMAD(revenue.held)} encore sous séquestre`}
        />
        <Stat label="Reversé aux agences" value={formatMAD(revenue.agencyNet)} />
        <Stat
          label="Taux d'annulation"
          value={`${analytics.cancellationRate} %`}
          hint={`${analytics.revenue.bookingsCounted} réservation(s) payée(s)`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Comptes" value={String(totalUsers)} hint={`${analytics.accounts.agencies} agence(s)`} />
        <Stat label="Documents en attente" value={String(analytics.queues.pendingUserDocs)} />
        <Stat label="Véhicules à valider" value={String(analytics.queues.pendingCarDocs)} />
        <Stat label="Signalements ouverts" value={String(analytics.queues.openReports)} />
      </div>

      {revenue.reversed > 0 && (
        <Card className="p-4">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {/* Reversals sit outside every revenue figure above, so they are
                called out rather than silently netted off. */}
            <strong>{formatMAD(revenue.reversed)}</strong> de versements ont été annulés. Ce montant
            est exclu du chiffre d'affaires ci-dessus.
          </p>
        </Card>
      )}

      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Réservations par statut
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(analytics.bookings).map(([status, bucket]) => (
            <li key={status} className="flex items-center justify-between gap-2 text-sm">
              <span style={{ color: "var(--text-secondary)" }}>{status}</span>
              <span style={{ color: "var(--text-primary)" }}>{bucket.count}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Meilleures agences
        </h2>
        {analytics.topAgencies.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-tertiary)" }}>
            Aucune donnée de revenus pour l'instant.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {analytics.topAgencies.map((agency) => (
              <li key={agency.agencyId} className="flex items-center justify-between gap-3 text-sm">
                <span style={{ color: "var(--text-primary)" }}>
                  {agency.name}
                  <span className="ml-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {agency.city}
                  </span>
                </span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {agency.bookings} · {formatMAD(agency.gross)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-xs uppercase tracking-wide" style={{ color: "var(--text-tertiary)" }}>
        {label}
      </span>
      <span className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
        {value}
      </span>
      {hint && (
        <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          {hint}
        </span>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- users */

type Toast = ReturnType<typeof useToast>["toast"];

function UsersTab({ onChanged, toast }: { onChanged: () => void; toast: Toast }) {
  const [items, setItems] = useState<AdminUser[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docStatus, setDocStatus] = useState("pending");
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<DecisionTarget | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const [busy, setBusy] = useState(false);
  const [suspendFor, setSuspendFor] = useState<AdminUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.listUsers({
        ...(docStatus ? { docStatus: docStatus as never } : {}),
        ...(query ? { q: query } : {}),
      });
      setItems(data.items);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, [docStatus, query]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirm(draft: DecisionDraft) {
    if (!target) return;
    setBusy(true);
    try {
      const updated = await adminApi.reviewUserDocuments(target.id, {
        decision: draft.decision,
        ...(draft.reason ? { reason: draft.reason } : {}),
      });
      setItems((prev) => applyDecisionToList(prev, updated));
      setTarget(null);
      onChanged();
      toast({
        title: draft.decision === "approve" ? "Documents validés" : "Documents refusés",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function suspend() {
    if (!suspendFor) return;
    const invalid = validateSuspension(suspendReason);
    if (invalid) {
      toast({ title: invalid, variant: "error" });
      return;
    }
    setBusy(true);
    try {
      const updated = await adminApi.suspendUser(suspendFor.id, suspendReason.trim());
      setItems((prev) => applyDecisionToList(prev, updated));
      setSuspendFor(null);
      setSuspendReason("");
      onChanged();
      toast({ title: "Compte suspendu", variant: "success" });
    } catch (err) {
      toast({
        title: "Suspension impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function reinstate(candidate: AdminUser) {
    try {
      const updated = await adminApi.reinstateUser(candidate.id);
      setItems((prev) => applyDecisionToList(prev, updated));
      onChanged();
      toast({ title: "Compte rétabli", variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Input
            label="Rechercher"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nom, e-mail ou téléphone"
          />
        </div>
        <Select label="Documents" value={docStatus} onChange={(e) => setDocStatus(e.target.value)}>
          <option value="">Tous</option>
          <option value="pending">En attente</option>
          <option value="verified">Validés</option>
          <option value="rejected">Refusés</option>
          <option value="unuploaded">Non déposés</option>
        </Select>
      </div>

      {error && (
        <p className="text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <EmptyState title="Aucun compte" description="Aucun utilisateur ne correspond à ce filtre." />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {item.name}
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {item.email} · {item.role}
                  </p>
                  {item.suspendedReason && (
                    <p className="mt-1 text-xs text-red-500">Suspendu : {item.suspendedReason}</p>
                  )}
                </div>

                <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                <Badge tone={statusTone(item.documents.status)}>
                  docs : {item.documents.status}
                </Badge>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("approve");
                      setTarget({ kind: "user", id: item.id, label: item.name });
                    }}
                  >
                    Valider
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("reject");
                      setTarget({ kind: "user", id: item.id, label: item.name });
                    }}
                  >
                    Refuser
                  </Button>
                  {item.status === "suspended" ? (
                    <Button size="sm" variant="secondary" onClick={() => void reinstate(item)}>
                      Rétablir
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setSuspendFor(item);
                        setSuspendReason("");
                      }}
                    >
                      Suspendre
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <DecisionModal
        open={target !== null}
        title={decision === "approve" ? "Valider les documents" : "Refuser les documents"}
        subject={target?.label ?? ""}
        decision={decision}
        busy={busy}
        onClose={() => setTarget(null)}
        onConfirm={(draft) => void confirm(draft)}
      />

      {suspendFor && (
        <Card className="flex flex-col gap-3 p-4">
          <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            Suspendre {suspendFor.name}
          </h3>
          <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
            La suspension déconnecte immédiatement toutes les sessions du compte.
          </p>
          <Textarea
            label="Motif (transmis à l'utilisateur)"
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            rows={3}
            maxLength={500}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSuspendFor(null)}>
              Annuler
            </Button>
            <Button variant="destructive" size="sm" loading={busy} onClick={() => void suspend()}>
              Confirmer la suspension
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- agencies */

function AgenciesTab({ onChanged, toast }: { onChanged: () => void; toast: Toast }) {
  const [items, setItems] = useState<AdminAgency[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [docStatus, setDocStatus] = useState("pending");
  const [target, setTarget] = useState<DecisionTarget | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.listAgencies(
        docStatus ? { docStatus: docStatus as never } : {}
      );
      setItems(data.items);
    } finally {
      setLoading(false);
    }
  }, [docStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirm(draft: DecisionDraft) {
    if (!target) return;
    setBusy(true);
    try {
      const updated = await adminApi.reviewAgencyDocuments(target.id, {
        decision: draft.decision,
        ...(draft.reason ? { reason: draft.reason } : {}),
      });
      setItems((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...item, ...updated, carCount: item.carCount, bookingCount: item.bookingCount }
            : item
        )
      );
      setTarget(null);
      onChanged();
      toast({
        title: draft.decision === "approve" ? "Agence validée" : "Dossier refusé",
        description:
          updated.archivedListings > 0
            ? `${updated.archivedListings} annonce(s) archivée(s).`
            : undefined,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Select label="Documents" value={docStatus} onChange={(e) => setDocStatus(e.target.value)}>
        <option value="">Tous</option>
        <option value="pending">En attente</option>
        <option value="verified">Validés</option>
        <option value="rejected">Refusés</option>
      </Select>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <EmptyState title="Aucune agence" description="Rien à valider dans cette file." />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {item.name}
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {item.city} · {item.carCount} véhicule(s) · {item.bookingCount} réservation(s)
                  </p>
                  {item.documents.registreCommerce && (
                    <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                      RC : {item.documents.registreCommerce}
                    </p>
                  )}
                </div>

                <Badge tone={statusTone(item.documents.status)}>{item.documents.status}</Badge>

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("approve");
                      setTarget({ kind: "agency", id: item.id, label: item.name });
                    }}
                  >
                    Valider
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("reject");
                      setTarget({ kind: "agency", id: item.id, label: item.name });
                    }}
                  >
                    Refuser
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <DecisionModal
        open={target !== null}
        title={decision === "approve" ? "Valider l'agence" : "Refuser le dossier"}
        subject={target?.label ?? ""}
        decision={decision}
        busy={busy}
        onClose={() => setTarget(null)}
        onConfirm={(draft) => void confirm(draft)}
      />
    </div>
  );
}

/* ------------------------------------------------------------- vehicles */

function VehiclesTab({ onChanged, toast }: { onChanged: () => void; toast: Toast }) {
  const [items, setItems] = useState<AdminCar[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [docStatus, setDocStatus] = useState("pending");
  const [target, setTarget] = useState<DecisionTarget | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.listCars(docStatus ? { docStatus: docStatus as never } : {});
      setItems(data.items);
    } finally {
      setLoading(false);
    }
  }, [docStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirm(draft: DecisionDraft) {
    if (!target) return;
    setBusy(true);
    try {
      const updated = await adminApi.reviewCarDocuments(target.id, {
        decision: draft.decision,
        ...(draft.reason ? { reason: draft.reason } : {}),
      });
      setItems((prev) => applyDecisionToList(prev, updated));
      setTarget(null);
      onChanged();
      toast({ title: "Décision enregistrée", variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function moderate(car: AdminCar, action: "archive" | "publish") {
    try {
      const updated = await adminApi.moderateCar(car.id, action);
      setItems((prev) => applyDecisionToList(prev, updated));
      toast({ title: action === "archive" ? "Annonce archivée" : "Annonce publiée", variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Select label="Documents" value={docStatus} onChange={(e) => setDocStatus(e.target.value)}>
        <option value="">Tous</option>
        <option value="pending">En attente</option>
        <option value="verified">Validés</option>
        <option value="rejected">Refusés</option>
      </Select>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <EmptyState title="Aucun véhicule" description="Rien à valider dans cette file." />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {item.make} {item.model} ({item.year})
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {item.agencyName} · {item.city}
                    {item.plate ? ` · ${item.plate}` : ""}
                  </p>
                </div>

                <Badge tone={statusTone(item.documents.status)}>{item.documents.status}</Badge>
                <Badge tone={item.status === "published" ? "success" : "neutral"}>{item.status}</Badge>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("approve");
                      setTarget({
                        kind: "car",
                        id: item.id,
                        label: `${item.make} ${item.model}`,
                      });
                    }}
                  >
                    Valider
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.documents.status === "unuploaded"}
                    onClick={() => {
                      setDecision("reject");
                      setTarget({
                        kind: "car",
                        id: item.id,
                        label: `${item.make} ${item.model}`,
                      });
                    }}
                  >
                    Refuser
                  </Button>
                  {item.status === "published" ? (
                    <Button size="sm" variant="secondary" onClick={() => void moderate(item, "archive")}>
                      Retirer
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={item.documents.status !== "verified"}
                      onClick={() => void moderate(item, "publish")}
                    >
                      Publier
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <DecisionModal
        open={target !== null}
        title={decision === "approve" ? "Valider le véhicule" : "Refuser les documents"}
        subject={target?.label ?? ""}
        decision={decision}
        busy={busy}
        onClose={() => setTarget(null)}
        onConfirm={(draft) => void confirm(draft)}
      />
    </div>
  );
}

/* -------------------------------------------------------------- reports */

function ReportsTab({ onChanged, toast }: { onChanged: () => void; toast: Toast }) {
  const [items, setItems] = useState<AdminReport[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [status, setStatus] = useState("open");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.listReports(status ? { status: status as never } : {});
      setItems(data.items);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(report: AdminReport, next: "reviewing" | "resolved" | "dismissed") {
    try {
      const updated = await adminApi.resolveReport(report.id, next, notes[report.id]);
      // Closing a report takes it out of an "open" filter; keeping it in
      // place under a filter it no longer matches invites a second verdict.
      setItems((prev) =>
        next === "reviewing"
          ? prev.map((item) => (item.id === report.id ? { ...item, ...updated } : item))
          : prev.filter((item) => item.id !== report.id)
      );
      onChanged();
      toast({ title: "Signalement mis à jour", variant: "success" });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="open">Ouverts</option>
        <option value="reviewing">En cours</option>
        <option value="resolved">Résolus</option>
        <option value="dismissed">Classés</option>
        <option value="">Tous</option>
      </Select>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <EmptyState title="Aucun signalement" description="La file de modération est vide." />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((report) => (
            <li key={report.id}>
              <Card className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="error">{REPORT_REASON_LABELS[report.reason] ?? report.reason}</Badge>
                  <Badge tone={statusTone(report.status)}>{report.status}</Badge>
                  <span className="ml-auto text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {new Date(report.createdAt).toLocaleDateString("fr-MA")}
                  </span>
                </div>

                <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                  <strong>{report.reporter?.name ?? "Utilisateur"}</strong> a signalé{" "}
                  {report.reportedUser
                    ? report.reportedUser.name
                    : report.car
                      ? `${report.car.make} ${report.car.model}`
                      : "une conversation"}
                </p>

                {report.details && (
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    {report.details}
                  </p>
                )}

                {report.status !== "resolved" && report.status !== "dismissed" && (
                  <>
                    <Textarea
                      label="Note de résolution"
                      value={notes[report.id] ?? ""}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [report.id]: e.target.value }))
                      }
                      rows={2}
                      maxLength={1000}
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      {report.status === "open" && (
                        <Button size="sm" variant="outline" onClick={() => void resolve(report, "reviewing")}>
                          Prendre en charge
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => void resolve(report, "dismissed")}>
                        Classer sans suite
                      </Button>
                      <Button size="sm" onClick={() => void resolve(report, "resolved")}>
                        Marquer résolu
                      </Button>
                    </div>
                  </>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- disputes */

function DisputesTab() {
  const [items, setItems] = useState<AdminDispute[]>([]);
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        setItems((await adminApi.listDisputes()).items);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (isLoading) return <Skeleton className="h-40" />;
  if (items.length === 0) {
    return (
      <EmptyState
        title="Aucun litige en cours"
        description="Aucune réservation n'a de fonds bloqués en attente d'arbitrage."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {items.map((dispute) => (
        <li key={dispute.id}>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-48 flex-1">
              <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                {dispute.car.make} {dispute.car.model}
              </p>
              <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                {dispute.renter.name} ↔ {dispute.agency.name}
              </p>
              <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                {new Date(dispute.startDate).toLocaleDateString("fr-MA")} –{" "}
                {new Date(dispute.endDate).toLocaleDateString("fr-MA")}
              </p>
            </div>
            <Badge tone="warning">{dispute.status}</Badge>
            <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              {formatMAD(dispute.totalPrice)}
            </span>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/* -------------------------------------------------------------- payouts */

function PayoutsTab() {
  const [items, setItems] = useState<AdminPayout[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems((await adminApi.listPayouts(status ? { status: status as never } : {})).items);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">Tous</option>
        <option value="pending">En attente</option>
        <option value="released">Libérés</option>
        <option value="reversed">Annulés</option>
        <option value="failed">Échoués</option>
      </Select>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <EmptyState title="Aucun versement" description="Aucun versement ne correspond à ce filtre." />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((payout) => (
            <li key={payout.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {payout.agencyName}
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {formatMAD(payout.grossAmount)} brut · commission {payout.commissionPct} % ·{" "}
                    {formatMAD(payout.netAmount)} net
                  </p>
                </div>
                <Badge tone={payout.status === "released" ? "success" : "warning"}>
                  {payout.status}
                </Badge>
                {payout.autoReleased && <Badge tone="info">automatique</Badge>}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- settings */

function SettingsTab({
  analytics,
  isSuperadmin,
  onChanged,
  toast,
}: {
  analytics: AdminAnalytics | null;
  isSuperadmin: boolean;
  onChanged: () => void;
  toast: Toast;
}) {
  const [value, setValue] = useState(String(analytics?.commission.pct ?? ""));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (analytics) setValue(String(analytics.commission.pct));
  }, [analytics]);

  const { error, pct } = validateCommission(value);

  async function save() {
    if (error) return;
    setBusy(true);
    try {
      const result = await adminApi.setCommission(pct);
      onChanged();
      toast({
        title: "Commission mise à jour",
        description: `${result.previousPct} % → ${result.commissionPct} %`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Modification impossible",
        description: err instanceof ApiError ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex max-w-lg flex-col gap-4 p-4">
      <div>
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
          Commission de la plateforme
        </h2>
        <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          Appliquée aux nouveaux versements uniquement. Les versements déjà créés conservent le
          taux figé au moment de la réservation.
        </p>
      </div>

      <Input
        label="Pourcentage prélevé"
        type="number"
        min={0}
        max={50}
        step={0.5}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={!isSuperadmin}
        aria-invalid={error ? true : undefined}
      />

      {error && (
        <p className="text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {!isSuperadmin && (
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Seul un super-administrateur peut modifier la commission.
        </p>
      )}

      <div className="flex justify-end">
        <Button loading={busy} disabled={!isSuperadmin || error !== null || busy} onClick={() => void save()}>
          Enregistrer
        </Button>
      </div>
    </Card>
  );
}
