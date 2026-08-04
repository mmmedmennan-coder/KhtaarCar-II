import { useCallback, useEffect, useState } from "react";
import type { OwnedCar } from "../../../../shared/types";
import type { CarsApi } from "../../api/cars";
import { ApiError } from "../../api/client";

/**
 * Fleet state for the agency screens.
 *
 * The list-mutating helpers are exported separately from the hook so their
 * behaviour (in particular: never reordering the list on an in-place update)
 * can be unit-tested without a renderer.
 */

/** Replaces a car in place, or prepends it when it's new. */
export function upsertCar(cars: readonly OwnedCar[], saved: OwnedCar): OwnedCar[] {
  const index = cars.findIndex((c) => c.id === saved.id);
  if (index === -1) return [saved, ...cars];
  const next = [...cars];
  next[index] = saved;
  return next;
}

export interface FleetStats {
  total: number;
  published: number;
  drafts: number;
  archived: number;
  needingDocuments: number;
  averagePrice: number;
}

export function summariseFleet(cars: readonly OwnedCar[]): FleetStats {
  const published = cars.filter((c) => c.status === "published");
  return {
    total: cars.length,
    published: published.length,
    drafts: cars.filter((c) => c.status === "draft").length,
    archived: cars.filter((c) => c.status === "archived").length,
    needingDocuments: cars.filter((c) => c.documents.status !== "verified").length,
    averagePrice:
      published.length === 0
        ? 0
        : Math.round(published.reduce((sum, c) => sum + c.basePrice, 0) / published.length),
  };
}

/** A car may only go live once an admin has approved its paperwork. */
export function canPublish(car: OwnedCar): boolean {
  return car.documents.status === "verified";
}

interface UseFleetResult {
  cars: OwnedCar[];
  stats: FleetStats;
  isLoading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  apply: (saved: OwnedCar) => void;
  removeLocal: (carId: string) => void;
}

export function useFleet(carsApi: CarsApi, agencyId: string | null | undefined): UseFleetResult {
  const [cars, setCars] = useState<OwnedCar[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!agencyId) {
      setCars([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      setCars(await carsApi.listForAgency(agencyId));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Impossible de charger votre flotte."
      );
    } finally {
      setIsLoading(false);
    }
  }, [carsApi, agencyId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const apply = useCallback((saved: OwnedCar) => {
    setCars((prev) => upsertCar(prev, saved));
  }, []);

  const removeLocal = useCallback((carId: string) => {
    setCars((prev) => prev.filter((c) => c.id !== carId));
  }, []);

  return {
    cars,
    stats: summariseFleet(cars),
    isLoading,
    error,
    reload,
    apply,
    removeLocal,
  };
}
