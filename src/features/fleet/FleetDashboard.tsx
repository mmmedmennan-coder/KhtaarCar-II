import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import { carsApi, type CarStatus, type OwnedCar } from "../../shared/api/cars";
import { formatMAD } from "../../../shared/format";
import { CarFormModal } from "./CarFormModal";
import { AvailabilityCalendar } from "./AvailabilityCalendar";
import { VehicleDocumentsModal } from "./VehicleDocumentsModal";

const STATUS_META: Record<CarStatus, { label: string; tone: "neutral" | "success" | "warning" }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  published: { label: "En ligne", tone: "success" },
  archived: { label: "Archivé", tone: "warning" },
};

const DOC_META: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "error" }> = {
  unuploaded: { label: "Documents manquants", tone: "neutral" },
  pending: { label: "Documents en vérification", tone: "warning" },
  verified: { label: "Documents validés", tone: "success" },
  rejected: { label: "Documents refusés", tone: "error" },
};

/** Agency-side fleet management: list, publish, schedule and document a fleet. */
export function FleetDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [cars, setCars] = useState<OwnedCar[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<OwnedCar | undefined>(undefined);
  const [isFormOpen, setFormOpen] = useState(false);
  const [calendarFor, setCalendarFor] = useState<OwnedCar | null>(null);
  const [documentsFor, setDocumentsFor] = useState<OwnedCar | null>(null);

  const agencyId = user?.agencyId;

  const load = useCallback(async () => {
    if (!agencyId) return;
    setIsLoading(true);
    setError(null);
    try {
      setCars(await carsApi.listForAgency(agencyId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger votre flotte.");
    } finally {
      setIsLoading(false);
    }
  }, [agencyId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Replaces one car in place so the list never flickers on a small change. */
  const upsert = useCallback((saved: OwnedCar) => {
    setCars((prev) => {
      const index = prev.findIndex((c) => c.id === saved.id);
      if (index === -1) return [saved, ...prev];
      const next = [...prev];
      next[index] = saved;
      return next;
    });
  }, []);

  const stats = useMemo(() => {
    const published = cars.filter((c) => c.status === "published");
    const averagePrice =
      published.length > 0
        ? Math.round(published.reduce((sum, c) => sum + c.basePrice, 0) / published.length)
        : 0;
    return {
      total: cars.length,
      published: published.length,
      drafts: cars.filter((c) => c.status === "draft").length,
      needingDocuments: cars.filter((c) => c.documents.status !== "verified").length,
      averagePrice,
    };
  }, [cars]);

  async function changeStatus(car: OwnedCar, status: CarStatus) {
    try {
      upsert(await carsApi.setStatus(car.id, status));
      toast({
        title: status === "published" ? "Véhicule publié" : "Statut mis à jour",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  async function remove(car: OwnedCar) {
    // Deleting a listing is not reversible, so it gets an explicit confirm.
    if (!window.confirm(`Supprimer définitivement ${car.make} ${car.model} ?`)) return;
    try {
      await carsApi.remove(car.id);
      setCars((prev) => prev.filter((c) => c.id !== car.id));
      toast({ title: "Véhicule supprimé", variant: "success" });
    } catch (err) {
      toast({
        title: "Suppression impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  if (!user || user.role !== "agency") {
    return <EmptyState title="Réservé aux agences" description="Connectez-vous avec un compte agence pour gérer une flotte." />;
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
            Ma flotte
          </h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {stats.total} véhicule{stats.total > 1 ? "s" : ""} · {stats.published} en ligne
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
        >
          <Plus size={16} aria-hidden="true" />
          Ajouter un véhicule
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label="Véhicules" value={String(stats.total)} />
        <StatTile label="En ligne" value={String(stats.published)} />
        <StatTile label="Brouillons" value={String(stats.drafts)} />
        <StatTile label="Prix moyen / jour" value={formatMAD(stats.averagePrice)} />
      </div>

      {stats.needingDocuments > 0 && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
          {stats.needingDocuments} véhicule{stats.needingDocuments > 1 ? "s" : ""} en attente de
          documents validés — ils ne peuvent pas être publiés tant que ce n'est pas fait.
        </p>
      )}

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : cars.length === 0 ? (
        <EmptyState
          title="Aucun véhicule pour l'instant"
          description="Ajoutez votre premier véhicule pour commencer à recevoir des demandes."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((car) => {
            const status = STATUS_META[car.status];
            const docs = DOC_META[car.documents.status] ?? DOC_META.unuploaded!;
            const canPublish = car.documents.status === "verified";

            return (
              <li key={car.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <img
                    src={car.imageUrl}
                    alt={`${car.make} ${car.model}`}
                    className="h-32 w-full rounded-lg object-cover"
                    loading="lazy"
                  />

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-medium" style={{ color: "var(--text-primary)" }}>
                        {car.make} {car.model} · {car.year}
                      </h2>
                      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                        {formatMAD(car.basePrice)}/jour · plancher {formatMAD(car.minPrice)}
                      </p>
                    </div>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={docs.tone}>{docs.label}</Badge>
                    <Badge tone="neutral">
                      {car.bookingFlow === "instant" ? "Réservation instantanée" : "Sur validation"}
                    </Badge>
                    {car.blockedDates.length > 0 && (
                      <Badge tone="neutral">{car.blockedDates.length} jour(s) bloqué(s)</Badge>
                    )}
                  </div>

                  {car.documents.status === "rejected" && car.documents.rejectionReason && (
                    <p className="text-xs text-red-500" role="alert">
                      Refus : {car.documents.rejectionReason}
                    </p>
                  )}

                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(car);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      Modifier
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setCalendarFor(car)}>
                      <CalendarDays size={14} aria-hidden="true" />
                      Calendrier
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setDocumentsFor(car)}>
                      <FileText size={14} aria-hidden="true" />
                      Documents
                    </Button>

                    {car.status === "published" ? (
                      <Button size="sm" variant="outline" onClick={() => changeStatus(car, "archived")}>
                        Retirer
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => changeStatus(car, "published")}
                        disabled={!canPublish}
                        title={canPublish ? undefined : "Documents non validés"}
                      >
                        Publier
                      </Button>
                    )}

                    <Button size="sm" variant="destructive" onClick={() => remove(car)}>
                      <Trash2 size={14} aria-hidden="true" />
                      Supprimer
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <CarFormModal
        open={isFormOpen}
        onClose={() => setFormOpen(false)}
        car={editing}
        onSaved={upsert}
      />
      <AvailabilityCalendar
        car={calendarFor}
        onClose={() => setCalendarFor(null)}
        onSaved={upsert}
      />
      <VehicleDocumentsModal
        car={documentsFor}
        onClose={() => setDocumentsFor(null)}
        onSaved={upsert}
      />
    </section>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {label}
      </p>
      <p className="font-display text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
        {value}
      </p>
    </Card>
  );
}
