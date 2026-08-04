import type { Prisma } from "@prisma/client";
import { carRepository, type CarWithAgency } from "../repositories/car.repository";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../lib/errors";
import { calculateBookingPrice, isRangeAvailable, type PriceBreakdown } from "./pricing.service";
import { toIsoDay } from "../../../shared/format";
import type {
  CarAvailabilityInput,
  CarDocumentsInput,
  CarQuery,
  CarStatusInput,
  CreateCarInput,
  QuoteInput,
  UpdateCarInput,
} from "../domain/schemas/car.schema";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

/** Flattens the agency relation and hides fields renters have no business seeing. */
export function toCarDto(car: CarWithAgency, includePrivate = false) {
  const dto = {
    id: car.id,
    make: car.make,
    model: car.model,
    year: car.year,
    category: car.category,
    transmission: car.transmission,
    fuel: car.fuel,
    seats: car.seats,
    city: car.city,
    agencyId: car.agencyId,
    agencyName: car.agency.name,
    agencyVerified: car.agency.verified,
    agencyLogoUrl: car.agency.logoUrl ?? undefined,
    basePrice: car.basePrice,
    salePrice: car.salePrice ?? undefined,
    description: car.description ?? undefined,
    mileageKm: car.mileageKm ?? undefined,
    imageUrl: car.imageUrl,
    images: car.images,
    videos: car.videos,
    features: car.features,
    rating: car.rating,
    reviewsCount: car.reviewsCount,
    mode: car.mode,
    status: car.status,
    blockedDates: car.blockedDates,
    deliveryAvailable: car.deliveryAvailable,
    deliveryFee: car.deliveryFee,
    weekendSurchargePct: car.weekendSurchargePct,
    weeklyDiscountPct: car.weeklyDiscountPct,
    monthlyDiscountPct: car.monthlyDiscountPct,
    bookingFlow: car.bookingFlow,
    minRentalDays: car.minRentalDays,
    maxRentalDays: car.maxRentalDays,
    cancellationRefundPct: car.cancellationRefundPct,
    cancellationCutoffHours: car.cancellationCutoffHours,
    createdAt: car.createdAt.toISOString(),
  };

  if (!includePrivate) return dto;

  // `minPrice` is the agency's negotiation floor and `plate` is PII-adjacent:
  // exposing either to renters would hand away the whole bargaining position.
  return {
    ...dto,
    minPrice: car.minPrice,
    plate: car.plate ?? undefined,
    documents: {
      registration: car.registrationDocUrl ?? undefined,
      insurance: car.insuranceDocUrl ?? undefined,
      ownership: car.ownershipDocUrl ?? undefined,
      status: car.docStatus,
      rejectionReason: car.docRejectionReason ?? undefined,
    },
  };
}

export type CarDto = ReturnType<typeof toCarDto>;

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

/** Throws unless the requester owns this listing (or is an admin). */
function assertCanManage(car: CarWithAgency, requester: Requester): void {
  const isOwner = requester.role === "agency" && requester.agencyId === car.agencyId;
  if (!isOwner && !isPrivileged(requester)) {
    throw new ForbiddenError("Vous ne pouvez gérer que les véhicules de votre agence.");
  }
}

export const carService = {
  async search(query: CarQuery) {
    const { items, total } = await carRepository.search(query);

    // Date filtering is applied in memory: blocked days live in a string
    // array, which Postgres can't index usefully for range containment.
    // The page is already capped at 60 rows, so the cost is bounded.
    const filtered =
      query.startDate && query.endDate
        ? items.filter((car) => isRangeAvailable(car.blockedDates, query.startDate!, query.endDate!))
        : items;

    return {
      items: filtered.map((car) => toCarDto(car)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  },

  async getById(id: string, requester?: Requester): Promise<CarDto> {
    const car = await carRepository.findById(id);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");

    const canSeePrivate =
      requester !== undefined &&
      ((requester.role === "agency" && requester.agencyId === car.agencyId) || isPrivileged(requester));

    // A draft or archived listing is invisible to everyone but its owner.
    if (car.status !== "published" && !canSeePrivate) {
      throw new NotFoundError("Véhicule non trouvé.");
    }

    return toCarDto(car, canSeePrivate);
  },

  async listForAgency(agencyId: string, requester: Requester): Promise<CarDto[]> {
    const isOwner = requester.role === "agency" && requester.agencyId === agencyId;
    if (!isOwner && !isPrivileged(requester)) {
      throw new ForbiddenError("Vous ne pouvez consulter que votre propre flotte.");
    }

    const cars = await carRepository.findByAgency(agencyId);
    return cars.map((car) => toCarDto(car, true));
  },

  async create(input: CreateCarInput, requester: Requester): Promise<CarDto> {
    if (requester.role !== "agency" && !isPrivileged(requester)) {
      throw new ForbiddenError("Seules les agences peuvent publier des véhicules.");
    }
    if (!requester.agencyId) {
      throw new ForbiddenError("Votre compte n'est rattaché à aucune agence.");
    }

    const car = await carRepository.create({
      ...toPersistable(input),
      // New listings start as drafts: an agency should be able to fill in
      // photos and documents before anything is visible to renters.
      status: "draft",
      blockedDates: [],
      agency: { connect: { id: requester.agencyId } },
    } as Prisma.CarCreateInput);

    return toCarDto(car, true);
  },

  async update(id: string, input: UpdateCarInput, requester: Requester): Promise<CarDto> {
    const existing = await carRepository.findById(id);
    if (!existing) throw new NotFoundError("Véhicule non trouvé.");
    assertCanManage(existing, requester);

    // The cross-field rules must hold against the merged result, not just the
    // patch: sending only `minPrice` must still be checked against the stored
    // `basePrice`.
    const mergedBase = input.basePrice ?? existing.basePrice;
    const mergedMin = input.minPrice ?? existing.minPrice;
    if (mergedMin > mergedBase) {
      throw new ValidationError("Certains champs sont invalides.", {
        minPrice: ["Le prix plancher ne peut pas dépasser le prix journalier."],
      });
    }

    const mergedMinDays = input.minRentalDays ?? existing.minRentalDays;
    const mergedMaxDays = input.maxRentalDays ?? existing.maxRentalDays;
    if (mergedMinDays > mergedMaxDays) {
      throw new ValidationError("Certains champs sont invalides.", {
        maxRentalDays: ["La durée maximale doit être supérieure ou égale à la durée minimale."],
      });
    }

    const mergedMode = input.mode ?? existing.mode;
    const mergedSalePrice = input.salePrice ?? existing.salePrice;
    if ((mergedMode === "SELL" || mergedMode === "BOTH") && mergedSalePrice == null) {
      throw new ValidationError("Certains champs sont invalides.", {
        salePrice: ["Un prix de vente est requis pour un véhicule mis en vente."],
      });
    }

    const car = await carRepository.update(id, toPersistable(input));
    return toCarDto(car, true);
  },

  async setStatus(id: string, input: CarStatusInput, requester: Requester): Promise<CarDto> {
    const existing = await carRepository.findById(id);
    if (!existing) throw new NotFoundError("Véhicule non trouvé.");
    assertCanManage(existing, requester);

    // Publishing is the gate that matters: an unverified vehicle must never
    // become bookable, no matter what the agency sets.
    if (input.status === "published" && existing.docStatus !== "verified" && !isPrivileged(requester)) {
      throw new ConflictError(
        "Les documents du véhicule doivent être validés avant sa publication."
      );
    }

    const car = await carRepository.update(id, { status: input.status });
    return toCarDto(car, true);
  },

  async updateAvailability(
    id: string,
    input: CarAvailabilityInput,
    requester: Requester
  ): Promise<CarDto> {
    const existing = await carRepository.findById(id);
    if (!existing) throw new NotFoundError("Véhicule non trouvé.");
    assertCanManage(existing, requester);

    const days = new Set(existing.blockedDates);
    for (const day of input.block) days.add(day);
    for (const day of input.unblock) days.delete(day);

    const car = await carRepository.update(id, { blockedDates: [...days].sort() });
    return toCarDto(car, true);
  },

  async submitDocuments(
    id: string,
    input: CarDocumentsInput,
    requester: Requester
  ): Promise<CarDto> {
    const existing = await carRepository.findById(id);
    if (!existing) throw new NotFoundError("Véhicule non trouvé.");
    assertCanManage(existing, requester);

    const car = await carRepository.update(id, {
      ...(input.registrationDocUrl !== undefined ? { registrationDocUrl: input.registrationDocUrl } : {}),
      ...(input.insuranceDocUrl !== undefined ? { insuranceDocUrl: input.insuranceDocUrl } : {}),
      ...(input.ownershipDocUrl !== undefined ? { ownershipDocUrl: input.ownershipDocUrl } : {}),
      docStatus: "pending",
      docRejectionReason: null,
    });

    return toCarDto(car, true);
  },

  async remove(id: string, requester: Requester): Promise<void> {
    const car = await carRepository.findById(id);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");
    assertCanManage(car, requester);

    await carRepository.delete(id);
  },

  /**
   * A binding price preview.
   *
   * Deliberately shares `calculateBookingPrice` with the booking flow so the
   * number quoted here is the number charged later.
   */
  async quote(input: QuoteInput): Promise<PriceBreakdown & { available: boolean; carId: string }> {
    const car = await carRepository.findById(input.carId);
    if (!car || car.status !== "published") throw new NotFoundError("Véhicule non trouvé.");

    if (input.delivery && !car.deliveryAvailable) {
      throw new ValidationError("Ce véhicule n'est pas proposé avec livraison.");
    }

    const breakdown = calculateBookingPrice({
      config: {
        pricePerDay: car.basePrice,
        weekendSurchargePct: car.weekendSurchargePct,
        weeklyDiscountPct: car.weeklyDiscountPct,
        monthlyDiscountPct: car.monthlyDiscountPct,
        deliveryFee: car.deliveryFee,
      },
      startDate: input.startDate,
      endDate: input.endDate,
      deliveryRequested: input.delivery,
    });

    if (breakdown.days < car.minRentalDays) {
      throw new ValidationError(
        `La durée minimale de location est de ${car.minRentalDays} jour(s).`
      );
    }
    if (breakdown.days > car.maxRentalDays) {
      throw new ValidationError(
        `La durée maximale de location est de ${car.maxRentalDays} jour(s).`
      );
    }

    return {
      ...breakdown,
      carId: car.id,
      available: isRangeAvailable(car.blockedDates, input.startDate, input.endDate),
    };
  },
};

/** Drops undefined keys so a PATCH never blanks a field it didn't mention. */
function toPersistable(input: Partial<CreateCarInput>): Prisma.CarUpdateInput {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) data[key] = value;
  }
  return data as Prisma.CarUpdateInput;
}

/** Exposed for the booking module: today's date as the canonical ISO day. */
export const todayIso = (): string => toIsoDay(new Date());
