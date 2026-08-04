import type { BookingStatus, Prisma } from "@prisma/client";
import { bookingRepository, type BookingWithRelations } from "../repositories/booking.repository";
import { carRepository } from "../repositories/car.repository";
import { userRepository } from "../repositories/user.repository";
import { prisma } from "../lib/prisma";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../lib/errors";
import { calculateBookingPrice, type PriceBreakdown } from "./pricing.service";
import { computeRefund, isCancellable, paymentStatusAfterCancellation } from "./cancellation.service";
import { capabilitiesFor } from "./identity.service";
import { enumerateDays } from "../../../shared/format";
import type {
  BookingQuery,
  CancelBookingInput,
  CreateBookingInput,
  PricingPreviewInput,
  RejectBookingInput,
} from "../domain/schemas/booking.schema";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

export function toBookingDto(booking: BookingWithRelations) {
  return {
    id: booking.id,
    carId: booking.carId,
    carMake: booking.car.make,
    carModel: booking.car.model,
    carImage: booking.car.imageUrl,
    renterId: booking.renterId,
    renterName: booking.renter.name,
    renterPhone: booking.renter.phone,
    agencyId: booking.agencyId,
    startDate: booking.startDate.toISOString(),
    endDate: booking.endDate.toISOString(),
    pricePerDay: booking.pricePerDay,
    totalPrice: booking.totalPrice,
    breakdown: (booking.breakdownJson as PriceBreakdown | null) ?? undefined,
    status: booking.status,
    paymentMethod: booking.paymentMethod,
    paymentStatus: booking.paymentStatus,
    escrowReleaseTime: booking.escrowReleaseTime?.toISOString(),
    deliveryRequested: booking.deliveryRequested,
    deliveryAddress: booking.deliveryAddress ?? undefined,
    pickupLocation: booking.pickupLocation ?? undefined,
    approvedAt: booking.approvedAt?.toISOString(),
    rejectedAt: booking.rejectedAt?.toISOString(),
    rejectionReason: booking.rejectionReason ?? undefined,
    cancelledAt: booking.cancelledAt?.toISOString(),
    cancellationReason: booking.cancellationReason ?? undefined,
    refundAmount: booking.refundAmount ?? undefined,
    negotiationId: booking.negotiationId ?? undefined,
    cancellationPolicy: {
      refundPct: booking.car.cancellationRefundPct,
      cutoffHours: booking.car.cancellationCutoffHours,
    },
    createdAt: booking.createdAt.toISOString(),
  };
}

export type BookingDto = ReturnType<typeof toBookingDto>;

/**
 * Resolves the daily rate for a booking.
 *
 * The client never supplies a price. It is either the vehicle's published
 * rate or, when an accepted negotiation is cited, the price both parties
 * agreed to — and only for the renter who negotiated it.
 */
async function resolvePricePerDay(params: {
  carId: string;
  basePrice: number;
  minPrice: number;
  renterId: string;
  negotiationId?: string;
}): Promise<number> {
  if (!params.negotiationId) return params.basePrice;

  const negotiation = await prisma.negotiation.findUnique({ where: { id: params.negotiationId } });
  if (!negotiation) throw new NotFoundError("Négociation introuvable.");
  if (negotiation.carId !== params.carId) {
    throw new ValidationError("Cette négociation ne concerne pas ce véhicule.");
  }
  if (negotiation.renterId !== params.renterId) {
    throw new ForbiddenError("Cette négociation appartient à un autre locataire.");
  }
  if (negotiation.status !== "accepted") {
    throw new ConflictError("Cette négociation n'a pas été acceptée.");
  }
  // Defence in depth: even an accepted negotiation cannot go below the floor
  // the agency configured, in case that floor was raised mid-conversation.
  if (negotiation.offeredPrice < params.minPrice) {
    throw new ConflictError("Le prix négocié est inférieur au minimum autorisé.");
  }

  return negotiation.offeredPrice;
}

export const bookingService = {
  async list(query: BookingQuery, requester: Requester) {
    const isAgency = requester.role === "agency" && requester.agencyId;

    const { items, total } = isAgency
      ? await bookingRepository.findForAgency(requester.agencyId!, query)
      : await bookingRepository.findForRenter(requester.id, query);

    return {
      items: items.map(toBookingDto),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  },

  async getById(id: string, requester: Requester): Promise<BookingDto> {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new NotFoundError("Réservation introuvable.");
    assertCanView(booking, requester);
    return toBookingDto(booking);
  },

  /** Price preview for a specific vehicle, honouring an accepted negotiation. */
  async preview(input: PricingPreviewInput, requester: Requester): Promise<PriceBreakdown> {
    const car = await carRepository.findById(input.carId);
    if (!car || car.status !== "published") throw new NotFoundError("Véhicule non trouvé.");

    const pricePerDay = await resolvePricePerDay({
      carId: car.id,
      basePrice: car.basePrice,
      minPrice: car.minPrice,
      renterId: requester.id,
      ...(input.negotiationId ? { negotiationId: input.negotiationId } : {}),
    });

    return calculateBookingPrice({
      config: {
        pricePerDay,
        weekendSurchargePct: car.weekendSurchargePct,
        weeklyDiscountPct: car.weeklyDiscountPct,
        monthlyDiscountPct: car.monthlyDiscountPct,
        deliveryFee: car.deliveryFee,
      },
      startDate: input.startDate,
      endDate: input.endDate,
      deliveryRequested: input.deliveryRequested,
    });
  },

  async create(input: CreateBookingInput, requester: Requester): Promise<BookingDto> {
    const car = await carRepository.findById(input.carId);
    if (!car || car.status !== "published") throw new NotFoundError("Véhicule non trouvé.");

    const renter = await userRepository.findById(requester.id);
    if (!renter) throw new UnauthorizedError();

    // An agency must not book its own cars — that is how a fleet fakes
    // occupancy and inflates its own ratings.
    if (requester.agencyId && requester.agencyId === car.agencyId) {
      throw new ForbiddenError("Vous ne pouvez pas réserver un véhicule de votre propre agence.");
    }

    const capabilities = capabilitiesFor(renter);
    if (!capabilities.canBook) {
      throw new ForbiddenError(capabilities.blockedReason ?? "Votre compte ne peut pas réserver.");
    }

    if (input.startDate.getTime() < startOfToday().getTime()) {
      throw new ValidationError("Certains champs sont invalides.", {
        startDate: ["La date de départ ne peut pas être dans le passé."],
      });
    }

    if (input.deliveryRequested && !car.deliveryAvailable) {
      throw new ValidationError("Certains champs sont invalides.", {
        deliveryRequested: ["Ce véhicule n'est pas proposé avec livraison."],
      });
    }

    const pricePerDay = await resolvePricePerDay({
      carId: car.id,
      basePrice: car.basePrice,
      minPrice: car.minPrice,
      renterId: requester.id,
      ...(input.negotiationId ? { negotiationId: input.negotiationId } : {}),
    });

    const breakdown = calculateBookingPrice({
      config: {
        pricePerDay,
        weekendSurchargePct: car.weekendSurchargePct,
        weeklyDiscountPct: car.weeklyDiscountPct,
        monthlyDiscountPct: car.monthlyDiscountPct,
        deliveryFee: car.deliveryFee,
      },
      startDate: input.startDate,
      endDate: input.endDate,
      deliveryRequested: input.deliveryRequested,
    });

    if (breakdown.days < car.minRentalDays) {
      throw new ValidationError(`La durée minimale de location est de ${car.minRentalDays} jour(s).`);
    }
    if (breakdown.days > car.maxRentalDays) {
      throw new ValidationError(`La durée maximale de location est de ${car.maxRentalDays} jour(s).`);
    }

    const days = enumerateDays(input.startDate, input.endDate);

    // Instant-booking vehicles are confirmed on the spot; manual ones wait
    // for the agency. Card payments go into escrow either way.
    const paidByCard = input.paymentMethod === "card";
    const status: BookingStatus =
      car.bookingFlow === "instant" ? (paidByCard ? "paid_reserved" : "approved") : "pending";

    const data: Prisma.BookingCreateInput = {
      car: { connect: { id: car.id } },
      renter: { connect: { id: renter.id } },
      agency: { connect: { id: car.agencyId } },
      startDate: input.startDate,
      endDate: input.endDate,
      pricePerDay,
      totalPrice: breakdown.totalPrice,
      breakdownJson: breakdown as unknown as Prisma.InputJsonValue,
      status,
      paymentMethod: input.paymentMethod,
      paymentStatus: paidByCard ? "held_escrow" : "unpaid",
      deliveryRequested: input.deliveryRequested,
      deliveryAddress: input.deliveryAddress ?? null,
      pickupLocation: input.pickupLocation ?? null,
      reservedDays: days,
      ...(status !== "pending" ? { approvedAt: new Date() } : {}),
      ...(input.negotiationId ? { negotiation: { connect: { id: input.negotiationId } } } : {}),
    };

    const result = await bookingRepository.createReserving(data, car.id, days);
    if ("conflict" in result) {
      throw new ConflictError(`Ces dates ne sont plus disponibles : ${result.conflict.join(", ")}.`);
    }

    // An accepted negotiation is single-use: mark it converted so the same
    // discount cannot be replayed on a second booking.
    if (input.negotiationId) {
      await prisma.negotiation.update({
        where: { id: input.negotiationId },
        data: { status: "converted" },
      });
    }

    return toBookingDto(result.booking);
  },

  /** The agency accepts a pending request on a manual-booking vehicle. */
  async approve(id: string, requester: Requester): Promise<BookingDto> {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new NotFoundError("Réservation introuvable.");
    assertAgencySide(booking, requester);

    if (booking.status !== "pending") {
      throw new ConflictError("Seule une demande en attente peut être approuvée.");
    }

    const paidByCard = booking.paymentMethod === "card";
    const updated = await bookingRepository.update(id, {
      status: paidByCard ? "paid_reserved" : "approved",
      approvedAt: new Date(),
      ...(paidByCard ? { paymentStatus: "held_escrow" } : {}),
    });

    return toBookingDto(updated);
  },

  async reject(id: string, input: RejectBookingInput, requester: Requester): Promise<BookingDto> {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new NotFoundError("Réservation introuvable.");
    assertAgencySide(booking, requester);

    if (booking.status !== "pending") {
      throw new ConflictError("Seule une demande en attente peut être refusée.");
    }

    // A refused request must give its days straight back to the calendar.
    const updated = await bookingRepository.updateReleasing(
      id,
      {
        status: "rejected",
        rejectedAt: new Date(),
        rejectionReason: input.reason,
        reservedDays: [],
        ...(booking.paymentStatus === "held_escrow"
          ? { paymentStatus: "refunded", refundAmount: booking.totalPrice }
          : {}),
      },
      booking.carId,
      booking.reservedDays
    );

    return toBookingDto(updated);
  },

  async cancel(id: string, input: CancelBookingInput, requester: Requester): Promise<BookingDto> {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new NotFoundError("Réservation introuvable.");

    const isRenter = booking.renterId === requester.id;
    const isAgencySide = requester.role === "agency" && requester.agencyId === booking.agencyId;
    if (!isRenter && !isAgencySide && !isPrivileged(requester)) {
      throw new ForbiddenError("Vous ne pouvez pas annuler cette réservation.");
    }

    if (!isCancellable(booking.status)) {
      throw new ConflictError("Cette réservation ne peut plus être annulée.");
    }

    // An agency cancelling on the renter's behalf always refunds in full —
    // the renter did nothing wrong, so the policy penalty must not apply.
    const decision = isRenter
      ? computeRefund({
          amountPaid: booking.totalPrice,
          startDate: booking.startDate,
          now: new Date(),
          policy: {
            refundPct: booking.car.cancellationRefundPct,
            cutoffHours: booking.car.cancellationCutoffHours,
          },
          paymentStatus: booking.paymentStatus,
        })
      : {
          tier: "full" as const,
          refundAmount: booking.paymentStatus === "unpaid" ? 0 : booking.totalPrice,
          explanation: "Annulation par l'agence : remboursement intégral.",
        };

    const updated = await bookingRepository.updateReleasing(
      id,
      {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelledById: requester.id,
        cancellationReason: input.reason,
        refundAmount: decision.refundAmount,
        paymentStatus: paymentStatusAfterCancellation(booking.paymentStatus, decision.refundAmount),
        reservedDays: [],
      },
      booking.carId,
      booking.reservedDays
    );

    return toBookingDto(updated);
  },

  /**
   * What a renter would get back if they cancelled right now. Shown before
   * the confirm dialog so nobody is surprised by the number afterwards.
   */
  async refundPreview(id: string, requester: Requester) {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new NotFoundError("Réservation introuvable.");
    assertCanView(booking, requester);

    const decision = computeRefund({
      amountPaid: booking.totalPrice,
      startDate: booking.startDate,
      now: new Date(),
      policy: {
        refundPct: booking.car.cancellationRefundPct,
        cutoffHours: booking.car.cancellationCutoffHours,
      },
      paymentStatus: booking.paymentStatus,
    });

    return { ...decision, cancellable: isCancellable(booking.status) };
  },
};

function startOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** A booking nobody is party to is reported as missing, not as forbidden. */
function assertCanView(booking: BookingWithRelations, requester: Requester): void {
  const isRenter = booking.renterId === requester.id;
  const isAgencySide = requester.role === "agency" && requester.agencyId === booking.agencyId;
  if (!isRenter && !isAgencySide && !isPrivileged(requester)) {
    throw new NotFoundError("Réservation introuvable.");
  }
}

function assertAgencySide(booking: BookingWithRelations, requester: Requester): void {
  const isAgencySide = requester.role === "agency" && requester.agencyId === booking.agencyId;
  if (!isAgencySide && !isPrivileged(requester)) {
    throw new ForbiddenError("Seule l'agence propriétaire peut traiter cette demande.");
  }
}
