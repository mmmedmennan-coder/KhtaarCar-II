import type { CarInput, OwnedCar } from "../../shared/api/cars";

/**
 * The add/edit-vehicle form model.
 *
 * Kept as plain functions with no React and no DOM so every rule — which
 * step a field belongs to, when a step may be left, how the form maps onto
 * the API payload — is unit-testable without rendering anything.
 */

export type FormValues = {
  make: string;
  model: string;
  year: string;
  category: string;
  transmission: string;
  fuel: string;
  seats: string;
  city: string;
  plate: string;
  mileageKm: string;
  description: string;
  imageUrl: string;
  images: string;
  videos: string;
  features: string;
  mode: string;
  basePrice: string;
  minPrice: string;
  salePrice: string;
  weekendSurchargePct: string;
  weeklyDiscountPct: string;
  monthlyDiscountPct: string;
  deliveryAvailable: boolean;
  deliveryFee: string;
  bookingFlow: string;
  minRentalDays: string;
  maxRentalDays: string;
  cancellationRefundPct: string;
  cancellationCutoffHours: string;
};

export const STEPS = ["vehicle", "media", "pricing", "policy"] as const;
export type Step = (typeof STEPS)[number];

export const STEP_LABELS: Record<Step, string> = {
  vehicle: "Véhicule",
  media: "Photos",
  pricing: "Tarification",
  policy: "Conditions",
};

export const emptyForm: FormValues = {
  make: "",
  model: "",
  year: String(new Date().getFullYear()),
  category: "Economy",
  transmission: "Manual",
  fuel: "Diesel",
  seats: "5",
  city: "",
  plate: "",
  mileageKm: "",
  description: "",
  imageUrl: "",
  images: "",
  videos: "",
  features: "",
  mode: "RENT",
  basePrice: "",
  minPrice: "",
  salePrice: "",
  weekendSurchargePct: "10",
  weeklyDiscountPct: "10",
  monthlyDiscountPct: "25",
  deliveryAvailable: false,
  deliveryFee: "150",
  bookingFlow: "instant",
  minRentalDays: "1",
  maxRentalDays: "90",
  cancellationRefundPct: "50",
  cancellationCutoffHours: "24",
};

/** Pre-fills the form when editing an existing listing. */
export function formFromCar(car: OwnedCar): FormValues {
  return {
    make: car.make,
    model: car.model,
    year: String(car.year),
    category: car.category,
    transmission: car.transmission,
    fuel: car.fuel,
    seats: String(car.seats),
    city: car.city,
    plate: car.plate ?? "",
    mileageKm: car.mileageKm !== undefined ? String(car.mileageKm) : "",
    description: car.description ?? "",
    imageUrl: car.imageUrl,
    images: car.images.join("\n"),
    videos: car.videos.join("\n"),
    features: car.features.join(", "),
    mode: car.mode,
    basePrice: String(car.basePrice),
    minPrice: String(car.minPrice),
    salePrice: car.salePrice !== undefined ? String(car.salePrice) : "",
    weekendSurchargePct: String(car.weekendSurchargePct),
    weeklyDiscountPct: String(car.weeklyDiscountPct),
    monthlyDiscountPct: String(car.monthlyDiscountPct),
    deliveryAvailable: car.deliveryAvailable,
    deliveryFee: String(car.deliveryFee),
    bookingFlow: car.bookingFlow,
    minRentalDays: String(car.minRentalDays),
    maxRentalDays: String(car.maxRentalDays),
    cancellationRefundPct: String(car.cancellationRefundPct),
    cancellationCutoffHours: String(car.cancellationCutoffHours),
  };
}

function splitLines(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function isHttps(value: string): boolean {
  return /^https:\/\/\S+$/.test(value.trim());
}

function toInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : undefined;
}

function percentProblem(value: string, label: string): string | undefined {
  const n = toInt(value);
  if (n === undefined) return `${label} doit être un nombre entier.`;
  if (n < 0 || n > 100) return `${label} doit être compris entre 0 et 100.`;
  return undefined;
}

/**
 * Validation, grouped by step so the wizard can block "Next" on exactly the
 * fields that step owns. Mirrors the server's zod schema — the server stays
 * the authority, this is just for immediate feedback.
 */
export function validateStep(step: Step, values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {};

  if (step === "vehicle") {
    if (values.make.trim().length === 0) errors.make = "La marque est requise.";
    if (values.model.trim().length === 0) errors.model = "Le modèle est requis.";
    if (values.city.trim().length === 0) errors.city = "La ville est requise.";

    const year = toInt(values.year);
    const maxYear = new Date().getFullYear() + 1;
    if (year === undefined || year < 1990 || year > maxYear) {
      errors.year = `L'année doit être comprise entre 1990 et ${maxYear}.`;
    }

    const seats = toInt(values.seats);
    if (seats === undefined || seats < 1 || seats > 12) {
      errors.seats = "Le nombre de places doit être compris entre 1 et 12.";
    }

    if (values.mileageKm.trim() !== "" && toInt(values.mileageKm) === undefined) {
      errors.mileageKm = "Le kilométrage doit être un nombre entier.";
    }
  }

  if (step === "media") {
    if (!isHttps(values.imageUrl)) {
      errors.imageUrl = "Une photo principale en HTTPS est requise.";
    }
    if (splitLines(values.images).some((url) => !isHttps(url))) {
      errors.images = "Chaque photo doit être un lien HTTPS.";
    }
    if (splitLines(values.videos).some((url) => !isHttps(url))) {
      errors.videos = "Chaque vidéo doit être un lien HTTPS.";
    }
  }

  if (step === "pricing") {
    const base = toInt(values.basePrice);
    const min = toInt(values.minPrice);

    if (base === undefined || base <= 0) errors.basePrice = "Le prix journalier doit être positif.";
    if (min === undefined || min <= 0) errors.minPrice = "Le prix plancher doit être positif.";
    if (base !== undefined && min !== undefined && min > base) {
      errors.minPrice = "Le prix plancher ne peut pas dépasser le prix journalier.";
    }

    if (values.mode === "SELL" || values.mode === "BOTH") {
      const sale = toInt(values.salePrice);
      if (sale === undefined || sale <= 0) {
        errors.salePrice = "Un prix de vente est requis pour un véhicule mis en vente.";
      }
    }

    const weekend = percentProblem(values.weekendSurchargePct, "La majoration week-end");
    if (weekend) errors.weekendSurchargePct = weekend;
    const weekly = percentProblem(values.weeklyDiscountPct, "La remise hebdomadaire");
    if (weekly) errors.weeklyDiscountPct = weekly;
    const monthly = percentProblem(values.monthlyDiscountPct, "La remise mensuelle");
    if (monthly) errors.monthlyDiscountPct = monthly;

    if (values.deliveryAvailable) {
      const fee = toInt(values.deliveryFee);
      if (fee === undefined || fee < 0) errors.deliveryFee = "Les frais de livraison sont invalides.";
    }
  }

  if (step === "policy") {
    const min = toInt(values.minRentalDays);
    const max = toInt(values.maxRentalDays);

    if (min === undefined || min < 1) errors.minRentalDays = "La durée minimale doit valoir au moins 1 jour.";
    if (max === undefined || max < 1) errors.maxRentalDays = "La durée maximale doit valoir au moins 1 jour.";
    if (min !== undefined && max !== undefined && min > max) {
      errors.maxRentalDays = "La durée maximale doit être supérieure ou égale à la durée minimale.";
    }

    const refund = percentProblem(values.cancellationRefundPct, "Le taux de remboursement");
    if (refund) errors.cancellationRefundPct = refund;

    const cutoff = toInt(values.cancellationCutoffHours);
    if (cutoff === undefined || cutoff < 0 || cutoff > 168) {
      errors.cancellationCutoffHours = "Le délai doit être compris entre 0 et 168 heures.";
    }
  }

  return errors;
}

export function validateAll(values: FormValues): Record<string, string> {
  return STEPS.reduce<Record<string, string>>(
    (acc, step) => ({ ...acc, ...validateStep(step, values) }),
    {}
  );
}

/** Which step a server-side field error belongs to, so we can jump there. */
export function stepForField(field: string): Step | undefined {
  for (const step of STEPS) {
    if (FIELDS_BY_STEP[step].includes(field)) return step;
  }
  return undefined;
}

const FIELDS_BY_STEP: Record<Step, string[]> = {
  vehicle: ["make", "model", "year", "category", "transmission", "fuel", "seats", "city", "plate", "mileageKm", "description"],
  media: ["imageUrl", "images", "videos", "features"],
  pricing: [
    "basePrice",
    "minPrice",
    "salePrice",
    "mode",
    "weekendSurchargePct",
    "weeklyDiscountPct",
    "monthlyDiscountPct",
    "deliveryAvailable",
    "deliveryFee",
  ],
  policy: [
    "bookingFlow",
    "minRentalDays",
    "maxRentalDays",
    "cancellationRefundPct",
    "cancellationCutoffHours",
  ],
};

/** Maps the string-based form onto the typed API payload. */
export function toCarInput(values: FormValues): CarInput {
  const mode = values.mode as CarInput["mode"];
  const salePrice = toInt(values.salePrice);
  const mileageKm = toInt(values.mileageKm);
  const description = values.description.trim();
  const plate = values.plate.trim();

  return {
    make: values.make.trim(),
    model: values.model.trim(),
    year: toInt(values.year)!,
    category: values.category as CarInput["category"],
    transmission: values.transmission as CarInput["transmission"],
    fuel: values.fuel as CarInput["fuel"],
    seats: toInt(values.seats)!,
    city: values.city.trim(),
    basePrice: toInt(values.basePrice)!,
    minPrice: toInt(values.minPrice)!,
    imageUrl: values.imageUrl.trim(),
    images: splitLines(values.images),
    videos: splitLines(values.videos),
    features: splitLines(values.features),
    mode,
    weekendSurchargePct: toInt(values.weekendSurchargePct)!,
    weeklyDiscountPct: toInt(values.weeklyDiscountPct)!,
    monthlyDiscountPct: toInt(values.monthlyDiscountPct)!,
    deliveryAvailable: values.deliveryAvailable,
    deliveryFee: toInt(values.deliveryFee) ?? 0,
    bookingFlow: values.bookingFlow as CarInput["bookingFlow"],
    minRentalDays: toInt(values.minRentalDays)!,
    maxRentalDays: toInt(values.maxRentalDays)!,
    cancellationRefundPct: toInt(values.cancellationRefundPct)!,
    cancellationCutoffHours: toInt(values.cancellationCutoffHours)!,
    // Optional fields are omitted rather than sent empty, so a PATCH never
    // blanks a value the user simply didn't touch.
    ...(salePrice !== undefined ? { salePrice } : {}),
    ...(mileageKm !== undefined ? { mileageKm } : {}),
    ...(description ? { description } : {}),
    ...(plate ? { plate } : {}),
  };
}

/**
 * Monthly revenue estimate shown next to the pricing step.
 * Weekend surcharge is folded in at the average rate of 2 weekend days in 7.
 */
export function estimateMonthlyRevenue(values: FormValues, occupancyPct = 60): number {
  const base = Number(values.basePrice);
  if (!Number.isFinite(base) || base <= 0) return 0;

  const weekendUplift = 1 + (Number(values.weekendSurchargePct) || 0) / 100 * (2 / 7);
  const bookedDays = 30 * (Math.min(100, Math.max(0, occupancyPct)) / 100);
  // A month-long booking would attract the monthly discount, so the estimate
  // is deliberately based on the weekly tier — the realistic middle case.
  const discount = 1 - (Number(values.weeklyDiscountPct) || 0) / 100;

  return Math.round(base * weekendUplift * bookedDays * discount);
}
