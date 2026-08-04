import { useCallback, useEffect, useRef, useState } from "react";
import { carsApi } from "../../../shared/api/cars";
import type { Car, CarFilters, CarSearchResult } from "../../../shared/api/cars";

interface UseCarsResult {
  cars: Car[];
  page: number;
  totalPages: number;
  total: number;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

const EMPTY: CarSearchResult = { items: [], page: 1, pageSize: 24, total: 0, totalPages: 1 };

/**
 * Minimal fetch-on-change hook. For a larger app this is exactly where
 * TanStack Query would pay for itself (caching, dedupe, background refetch);
 * swapping this hook's internals for `useQuery` later is a contained,
 * one-file change.
 *
 * The request counter guards against a slow earlier response overwriting a
 * faster later one when filters change quickly.
 */
export function useCars(filters: CarFilters): UseCarsResult {
  const [result, setResult] = useState<CarSearchResult>(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestId = useRef(0);

  const serialisedFilters = JSON.stringify(filters);

  useEffect(() => {
    const thisRequest = ++requestId.current;
    setIsLoading(true);
    setError(null);

    carsApi
      .search(JSON.parse(serialisedFilters) as CarFilters)
      .then((data) => {
        if (requestId.current === thisRequest) setResult(data);
      })
      .catch((err: unknown) => {
        if (requestId.current === thisRequest) {
          setError(err instanceof Error ? err.message : "Impossible de charger les véhicules.");
        }
      })
      .finally(() => {
        if (requestId.current === thisRequest) setIsLoading(false);
      });
  }, [serialisedFilters, reloadToken]);

  const refetch = useCallback(() => setReloadToken((t) => t + 1), []);

  return {
    cars: result.items,
    page: result.page,
    totalPages: result.totalPages,
    total: result.total,
    isLoading,
    error,
    refetch,
  };
}
