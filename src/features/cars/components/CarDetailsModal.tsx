import { Fuel, Gauge, MapPin, Star, Users, Check } from "lucide-react";
import { Modal } from "../../../shared/components/ui/Modal";
import { Badge } from "../../../shared/components/ui/Badge";
import { Button } from "../../../shared/components/ui/Button";
import { useToast } from "../../../shared/components/ui/Toast";
import { useAuth } from "../../../shared/hooks/useAuth";
import type { Car } from "../../../types";
import { formatMAD } from "../../../../shared/format";

interface CarDetailsModalProps {
  car: Car | null;
  onClose: () => void;
  onRequestAuth: () => void;
}

export function CarDetailsModal({ car, onClose, onRequestAuth }: CarDetailsModalProps) {
  const { toast } = useToast();
  const { user } = useAuth();

  if (!car) return null;

  function requireAuthThen(action: string) {
    if (!user) {
      onRequestAuth();
      return;
    }
    // Booking + negotiation flows land in the next module (see README).
    toast({ title: action, description: "Cette étape sera disponible avec le module réservation.", variant: "info" });
  }

  return (
    <Modal open={Boolean(car)} onClose={onClose} size="lg">
      <div className="grid grid-cols-1 md:grid-cols-2">
        <div className="relative h-64 md:h-full">
          <img src={car.imageUrl} alt={`${car.make} ${car.model}`} className="h-full w-full object-cover" />
        </div>

        <div className="flex flex-col p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                {car.make} {car.model}
              </h2>
              <p className="mt-1 flex items-center gap-1 text-sm" style={{ color: "var(--text-tertiary)" }}>
                <MapPin size={14} />
                {car.city} · {car.year} · {car.agencyName}
              </p>
            </div>
            {car.rating > 0 && (
              <div className="flex shrink-0 items-center gap-1 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                <Star size={14} className="fill-amber-400 text-amber-400" />
                {car.rating.toFixed(1)}
                <span style={{ color: "var(--text-tertiary)" }}>({car.reviewsCount})</span>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div className="flex flex-col items-center gap-1 rounded-xl border p-3" style={{ borderColor: "var(--border-subtle)" }}>
              <Gauge size={16} style={{ color: "var(--accent)" }} />
              <span style={{ color: "var(--text-secondary)" }}>{car.transmission === "Automatic" ? "Auto" : "Manuelle"}</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl border p-3" style={{ borderColor: "var(--border-subtle)" }}>
              <Users size={16} style={{ color: "var(--accent)" }} />
              <span style={{ color: "var(--text-secondary)" }}>{car.seats} places</span>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl border p-3" style={{ borderColor: "var(--border-subtle)" }}>
              <Fuel size={16} style={{ color: "var(--accent)" }} />
              <span style={{ color: "var(--text-secondary)" }}>{car.fuel}</span>
            </div>
          </div>

          {car.features.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Équipements</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {car.features.map((f) => (
                  <Badge key={f} tone="neutral">
                    <Check size={11} /> {f}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto flex items-center justify-between gap-4 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
            <div>
              <p className="font-display text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                {formatMAD(car.mode === "SELL" ? (car.salePrice ?? car.basePrice) : car.basePrice)}
              </p>
              {/* The agency's negotiation floor is never shown to a renter —
                  publishing it would hand away the whole bargaining position. */}
              <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                {car.mode === "SELL" ? "prix de vente" : "par jour"}
                {car.mode !== "SELL" && " · prix négociable"}
              </p>
            </div>
            <div className="flex gap-2">
              {car.mode !== "SELL" && (
                <Button variant="outline" onClick={() => requireAuthThen("Négocier le prix")}>
                  Négocier
                </Button>
              )}
              <Button onClick={() => requireAuthThen("Réserver")}>Réserver</Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
