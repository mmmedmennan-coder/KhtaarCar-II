import { api } from "./client";

/**
 * Vehicle API surface.
 *
 * Two DTO shapes come back from the server: the public one, and the owner
 * view that additionally carries the negotiation floor, the plate and the
 * document status. They are modelled separately so a component cannot read a
 * private field off a listing that never contains one.
 */

export type CarMode = "RENT" | "SELL" | "BOTH";
export type CarStatus = "draft" | "published" | "archived";
export type BookingFlow = "instant" | "manual";
export type DocumentStatus = "unuploaded" | "pending" | "verified" | "rejected";

export interface Car {
  id: string;
  make: string;
  model: string;
  year: number;
  category: "SUV" | "Luxury" | "Sedan" | "Economy" | "Electric";
  transmission: "Automatic" | "Manual";
  fuel: "Diesel" | "Gasoline" | "Electric" | "Hybrid";
  seats: number;
  city: string;
  agencyId: string;
  agencyName: string;
  agencyVerified: boolean;
  agencyLogoUrl?: string;
  basePrice: number;
  salePrice?: number;
  description?: string;
  mileageKm?: number;
  imageUrl: string;
  images: string[];
  videos: string[];
  features: string[];
  rating: number;
  reviewsCount: number;
  mode: CarMode;
  status: CarStatus;
  blockedDates: string[];
  deliveryAvailable: boolean;
  deliveryFee: number;
  weekendSurchargePct: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  bookingFlow: BookingFlow;
  minRentalDays: number;
  maxRentalDays: number;
  cancellationRefundPct: number;
  cancellationCutoffHours: number;
  createdAt: string;
}

/** What the owning agency (or an admin) sees on top of the public fields. */
export interface OwnedCar extends Car {
  minPrice: number;
  plate?: string;
  documents: {
    registration?: string;
    insurance?: string;
    ownership?: string;
    status: DocumentStatus;
    rejectionReason?: string;
  };
}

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

export interface CarInput {
  make: string;
  model: string;
  year: number;
  category: Car["category"];
  transmission: Car["transmission"];
  fuel: Car["fuel"];
  seats: number;
  city: string;
  basePrice: number;
  minPrice: number;
  salePrice?: number;
  imageUrl: string;
  images?: string[];
  videos?: string[];
  features?: string[];
  description?: string;
  mileageKm?: number;
  plate?: string;
  mode?: CarMode;
  weekendSurchargePct?: number;
  weeklyDiscountPct?: number;
  monthlyDiscountPct?: number;
  deliveryAvailable?: boolean;
  deliveryFee?: number;
  bookingFlow?: BookingFlow;
  minRentalDays?: number;
  maxRentalDays?: number;
  cancellationRefundPct?: number;
  cancellationCutoffHours?: number;
}

function buildQuery(filters: CarFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    // "Toutes"/"Toutes les villes" are the UI's "no filter" sentinels; sending
    // them would have the server search for a city literally named that.
    if (value === undefined || value === "" || value === "Toutes" || value === "Toutes les villes") {
      continue;
    }
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const carsApi = {
  search: (filters: CarFilters = {}) => api.get<CarSearchResult>(`/api/cars${buildQuery(filters)}`),

  getById: (id: string) => api.get<Car | OwnedCar>(`/api/cars/${id}`),

  quote: (input: { carId: string; startDate: string; endDate: string; delivery?: boolean }) =>
    api.post<PriceQuote>("/api/cars/quote", input),

  listForAgency: (agencyId: string) => api.get<OwnedCar[]>(`/api/cars/agency/${agencyId}`),

  create: (input: CarInput) => api.post<OwnedCar>("/api/cars", input),

  update: (id: string, input: Partial<CarInput>) => api.patch<OwnedCar>(`/api/cars/${id}`, input),

  setStatus: (id: string, status: CarStatus) =>
    api.patch<OwnedCar>(`/api/cars/${id}/status`, { status }),

  updateAvailability: (id: string, input: { block?: string[]; unblock?: string[] }) =>
    api.patch<OwnedCar>(`/api/cars/${id}/availability`, input),

  submitDocuments: (
    id: string,
    input: { registrationDocUrl?: string; insuranceDocUrl?: string; ownershipDocUrl?: string }
  ) => api.post<OwnedCar>(`/api/cars/${id}/documents`, input),

  remove: (id: string) => api.delete<void>(`/api/cars/${id}`),
};

/** Type guard: did this listing come back with the owner-only fields? */
export function isOwnedCar(car: Car | OwnedCar): car is OwnedCar {
  return "minPrice" in car;
}
