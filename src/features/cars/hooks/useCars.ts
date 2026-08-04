import { useEffect, useRef, useState } from "react";
import { carsApi } from "../../../shared/api/cars";
import type { CarFilters } from "../../../shared/api/cars";
import type { Car } from "../../../types";

interface UseCarsResult {
  cars: Car[];
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Minimal fetch-on-change hook. For a larger app this is exactly where
 * TanStack Query would pay for itself (caching, dedupe, background
 * refetch) — kept dependency-free here since it's not installable in this
 * environment; swapping this hook's internals for `useQuery` later is a
 * contained, one-file change.
 */
export function useCars(filters: CarFilters): UseCarsResult {
  const [cars, setCars] = useState<Car[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const thisRequest = ++requestId.current;
    setIsLoading(true);
    setError(null);

    carsApi
      .list(filters)
      .then((data) => {
        if (requestId.current === thisRequest) setCars(data);
      })
      .catch((err) => {
        if (requestId.current === thisRequest) {
          setError(err instanceof Error ? err.message : "Impossible de charger les véhicules.");
        }
      })
      .finally(() => {
        if (requestId.current === thisRequest) setIsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters), reloadToken]);

  return { cars, isLoading, error, refetch: () => setReloadToken((t) => t + 1) };
}
