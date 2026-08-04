import { api } from "./client";
import type { Car } from "../../types";

export interface CarFilters {
  city?: string;
  category?: string;
  transmission?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  mode?: "ALL" | "RENT" | "SELL";
}

function buildQuery(filters: CarFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== "Toutes" && value !== "Toutes les villes") {
      params.set(key, String(value));
    }
  });
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const carsApi = {
  list: (filters: CarFilters = {}) => api.get<Car[]>(`/api/cars${buildQuery(filters)}`),
  getById: (id: string) => api.get<Car>(`/api/cars/${id}`),
};
