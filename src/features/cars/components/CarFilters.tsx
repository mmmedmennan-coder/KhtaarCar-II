import { useState } from "react";
import { SlidersHorizontal, Search, X } from "lucide-react";
import { Input } from "../../../shared/components/ui/Input";
import { Select } from "../../../shared/components/ui/Select";
import { Button } from "../../../shared/components/ui/Button";
import type { CarFilters as CarFiltersType } from "../../../shared/api/cars";

const CITIES = ["Toutes les villes", "Casablanca", "Marrakech", "Rabat", "Tanger", "Agadir", "Fès"];
const CATEGORIES = ["Toutes", "SUV", "Luxury", "Sedan", "Economy", "Electric"];
const TRANSMISSIONS = [
  { value: "", label: "Toutes" },
  { value: "Automatic", label: "Automatique" },
  { value: "Manual", label: "Manuelle" },
];

interface CarFiltersProps {
  filters: CarFiltersType;
  onChange: (next: CarFiltersType) => void;
}

export function CarFiltersBar({ filters, onChange }: CarFiltersProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const update = (patch: Partial<CarFiltersType>) => onChange({ ...filters, ...patch });

  const activeCount = [filters.city, filters.category, filters.transmission].filter(
    (v) => v && v !== "Toutes" && v !== "Toutes les villes"
  ).length;

  const FilterFields = (
    <>
      <Select
        label="Ville"
        value={filters.city ?? "Toutes les villes"}
        onChange={(e) => update({ city: e.target.value })}
      >
        {CITIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
      <Select
        label="Catégorie"
        value={filters.category ?? "Toutes"}
        onChange={(e) => update({ category: e.target.value })}
      >
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
      <Select
        label="Transmission"
        value={filters.transmission ?? ""}
        onChange={(e) => update({ transmission: e.target.value })}
      >
        {TRANSMISSIONS.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </Select>
    </>
  );

  return (
    <div className="w-full">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Input
            label="Rechercher"
            placeholder="Marque, modèle, ville..."
            value={filters.search ?? ""}
            onChange={(e) => update({ search: e.target.value })}
            aria-label="Rechercher un véhicule"
          />
        </div>

        {/* Desktop: inline filters */}
        <div className="hidden gap-3 sm:flex">{FilterFields}</div>

        {/* Mobile: toggle button */}
        <Button
          variant="outline"
          className="sm:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
        >
          <SlidersHorizontal size={16} />
          Filtres
          {activeCount > 0 && (
            <span className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-xs text-[var(--accent-contrast)]">
              {activeCount}
            </span>
          )}
        </Button>
      </div>

      {mobileOpen && (
        <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border p-4 sm:hidden" style={{ borderColor: "var(--border-subtle)" }}>
          {FilterFields}
          <Button variant="ghost" size="sm" onClick={() => setMobileOpen(false)} className="justify-self-start">
            <X size={14} /> Fermer
          </Button>
        </div>
      )}

      {activeCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
          <Search size={12} />
          {activeCount} filtre{activeCount > 1 ? "s" : ""} actif{activeCount > 1 ? "s" : ""}
          <button
            className="underline underline-offset-2 hover:text-[var(--accent)]"
            onClick={() => onChange({ ...filters, city: undefined, category: undefined, transmission: undefined })}
          >
            Réinitialiser
          </button>
        </div>
      )}
    </div>
  );
}
