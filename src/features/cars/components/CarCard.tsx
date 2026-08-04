import { Fuel, Gauge, MapPin, Star, Users } from "lucide-react";
import { motion } from "motion/react";
import { Card } from "../../../shared/components/ui/Card";
import { Badge } from "../../../shared/components/ui/Badge";
import { Button } from "../../../shared/components/ui/Button";
import type { Car } from "../../../types";

interface CarCardProps {
  car: Car;
  onView: (car: Car) => void;
}

const MODE_LABEL: Record<Car["mode"], string> = {
  RENT: "À louer",
  SELL: "À vendre",
  BOTH: "Louer ou acheter",
};

export function CarCard({ car, onView }: CarCardProps) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      <Card className="group overflow-hidden hover:shadow-elevated">
        <button
          onClick={() => onView(car)}
          className="block w-full text-left"
          aria-label={`Voir les détails de ${car.make} ${car.model}`}
        >
          <div className="relative h-48 w-full overflow-hidden">
            <img
              src={car.imageUrl}
              alt={`${car.make} ${car.model}`}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute left-3 top-3 flex gap-1.5">
              <Badge tone="accent" className="backdrop-blur-md">
                {MODE_LABEL[car.mode]}
              </Badge>
            </div>
            {car.rating > 0 && (
              <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs font-medium text-white backdrop-blur-md">
                <Star size={12} className="fill-amber-400 text-amber-400" />
                {car.rating.toFixed(1)}
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-display text-base font-semibold" style={{ color: "var(--text-primary)" }}>
                  {car.make} {car.model}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
                  <MapPin size={12} />
                  {car.city} · {car.year}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
              <span className="flex items-center gap-1">
                <Gauge size={13} /> {car.transmission === "Automatic" ? "Automatique" : "Manuelle"}
              </span>
              <span className="flex items-center gap-1">
                <Users size={13} /> {car.seats} places
              </span>
              <span className="flex items-center gap-1">
                <Fuel size={13} /> {car.fuel}
              </span>
            </div>
          </div>
        </button>

        <div className="flex items-center justify-between gap-3 border-t p-4" style={{ borderColor: "var(--border-subtle)" }}>
          <div>
            <p className="font-display text-lg font-bold" style={{ color: "var(--text-primary)" }}>
              {car.basePrice.toLocaleString("fr-FR")} MAD
            </p>
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              {car.mode === "SELL" ? "prix total" : "par jour"}
            </p>
          </div>
          <Button size="sm" onClick={() => onView(car)}>
            Voir détails
          </Button>
        </div>
      </Card>
    </motion.div>
  );
}
