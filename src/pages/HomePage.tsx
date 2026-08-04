import { useState } from "react";
import { motion } from "motion/react";
import { Car as CarIcon, ShieldCheck, Sparkles } from "lucide-react";
import { CarCard } from "../features/cars/components/CarCard";
import { CarFiltersBar } from "../features/cars/components/CarFilters";
import { useCars } from "../features/cars/hooks/useCars";
import { CarCardSkeleton } from "../shared/components/ui/Skeleton";
import { EmptyState, ErrorState } from "../shared/components/ui/EmptyState";
import type { CarFilters } from "../shared/api/cars";
import type { Car } from "../types";

interface HomePageProps {
  onSelectCar: (car: Car) => void;
}

const TRUST_ITEMS = [
  { icon: ShieldCheck, label: "Agences vérifiées" },
  { icon: Sparkles, label: "Négociation directe assistée par IA" },
  { icon: CarIcon, label: "+500 véhicules au Maroc" },
];

export function HomePage({ onSelectCar }: HomePageProps) {
  const [filters, setFilters] = useState<CarFilters>({});
  const { cars, isLoading, error, refetch } = useCars(filters);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden px-4 pb-14 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="font-display text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl"
            style={{ color: "var(--text-primary)" }}
          >
            Louez ou vendez une voiture,{" "}
            <span style={{ color: "var(--accent)" }}>au juste prix.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="mx-auto mt-4 max-w-2xl text-base sm:text-lg"
            style={{ color: "var(--text-secondary)" }}
          >
            La première plateforme marocaine de location automobile avec négociation directe entre
            particuliers et agences vérifiées.
          </motion.p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {TRUST_ITEMS.map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-sm" style={{ color: "var(--text-tertiary)" }}>
                <Icon size={16} style={{ color: "var(--accent)" }} />
                {label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Browse */}
      <section id="browse" className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div
          className="sticky top-16 z-20 -mx-4 border-b px-4 py-4 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border sm:px-5"
          style={{ background: "color-mix(in srgb, var(--surface-base) 90%, transparent)", borderColor: "var(--border-subtle)" }}
        >
          <CarFiltersBar filters={filters} onChange={setFilters} />
        </div>

        <div className="mt-6">
          {isLoading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <CarCardSkeleton key={i} />
              ))}
            </div>
          ) : error ? (
            <ErrorState onRetry={refetch} />
          ) : cars.length === 0 ? (
            <EmptyState
              title="Aucun véhicule trouvé"
              description="Essayez d'élargir votre recherche ou de réinitialiser les filtres."
              action={{ label: "Réinitialiser les filtres", onClick: () => setFilters({}) }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {cars.map((car) => (
                <CarCard key={car.id} car={car} onView={onSelectCar} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
