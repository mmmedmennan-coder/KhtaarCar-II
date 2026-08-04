import type { ApiClient } from "./client";
import type { Car, CarStatus, OwnedCar } from "../../../shared/types";

export interface CarFilters {
  city?: string;
  category?: string;
  transmission?: string;
  fuel?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  minSeats?: number;
  mode?: "ALL" | "RENT" | "SELL";
  startDate?: string;
  endDate?: string;
  deliveryOnly?: boolean;
  sort?: "recent" | "price_asc" | "price_desc" | "rating";
  page?: number;
  pageSize?: number;
}

export interface CarSearchResult {
  items: Car[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PriceQuote {
  carId: string;
  days: number;
  pricePerDay: number;
  baseSubtotal: number;
  weekendSurchargeTotal: number;
  weekendDays: number;
  longTermDiscount: number;
  discountTier: "none" | "weekly" | "monthly";
  deliveryFee: number;
  taxes: number;
  totalPrice: number;
  available: boolean;
}

/**
 * Serialises filters into a query string, dropping the UI's "no filter"
 * sentinels. Exported so the exact behaviour can be unit-tested — a filter
 * silently sent as the literal string "Toutes" would return nothing and look
 * like an empty catalogue.
 */
export function buildCarQuery(filters: CarFilters): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === "" || value === "Toutes" || value === "Toutes les villes") {
      continue;
    }
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

export function createCarsApi(client: ApiClient) {
  return {
    search: (filters: CarFilters = {}) =>
      client.get<CarSearchResult>(`/api/cars${buildCarQuery(filters)}`),

    getById: (id: string) => client.get<Car | OwnedCar>(`/api/cars/${id}`),

    quote: (input: { carId: string; startDate: string; endDate: string; delivery?: boolean }) =>
      client.post<PriceQuote>("/api/cars/quote", input),

    listForAgency: (agencyId: string) => client.get<OwnedCar[]>(`/api/cars/agency/${agencyId}`),

    setStatus: (id: string, status: CarStatus) =>
      client.patch<OwnedCar>(`/api/cars/${id}/status`, { status }),

    updateAvailability: (id: string, input: { block?: string[]; unblock?: string[] }) =>
      client.patch<OwnedCar>(`/api/cars/${id}/availability`, input),

    submitDocuments: (
      id: string,
      input: { registrationDocUrl?: string; insuranceDocUrl?: string; ownershipDocUrl?: string }
    ) => client.post<OwnedCar>(`/api/cars/${id}/documents`, input),

    remove: (id: string) => client.delete<void>(`/api/cars/${id}`),
  };
}

export type CarsApi = ReturnType<typeof createCarsApi>;
