import { bookingRepository } from "../repositories/booking.repository";
import { carRepository } from "../repositories/car.repository";
import { userRepository } from "../repositories/user.repository";
import { notificationService } from "./notification.service";
import { calculateBookingPrice } from "./pricing.service";
import { ForbiddenError, NotFoundError } from "../lib/errors";
import type { CreateBookingInput, UpdateBookingInput } from "../domain/schemas/booking.schema";
import type { AuthenticatedRequest } from "../middleware/auth";

function toDto(booking: Awaited<ReturnType<typeof bookingRepository.findById>>) {
  if (!booking) return booking;
  const { car, breakdownJson, ...rest } = booking as any;
  return {
    ...rest,
    carModel: `${car.make} ${car.model}`,
    carImage: car.imageUrl,
    breakdown: breakdownJson ?? undefined,
  };
}

export const bookingService = {
  async listForUser(requester: NonNullable<AuthenticatedRequest["user"]>) {
    const bookings =
      requester.role === "agency" && requester.agencyId
        ? await bookingRepository.findForAgency(requester.agencyId)
        : await bookingRepository.findForRenter(requester.id);
    return bookings.map(toDto);
  },

  async create(input: CreateBookingInput, requester: NonNullable<AuthenticatedRequest["user"]>) {
    const car = await carRepository.findById(input.carId);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");

    const renter = await userRepository.findById(requester.id);
    if (!renter) throw new NotFoundError("Utilisateur non trouvé.");

    const breakdown = calculateBookingPrice({
      config: {
        pricePerDay: input.pricePerDay,
        weekendSurchargePct: car.weekendSurchargePct,
        weeklyDiscountPct: car.weeklyDiscountPct,
        monthlyDiscountPct: car.monthlyDiscountPct,
        deliveryFee: car.deliveryFee,
      },
      startDate: input.startDate,
      endDate: input.endDate,
      deliveryRequested: input.deliveryRequested,
    });

    const isCard = input.paymentMethod === "card";

    const booking = await bookingRepository.create({
      car: { connect: { id: car.id } },
      renter: { connect: { id: renter.id } },
      agency: { connect: { id: car.agencyId } },
      startDate: input.startDate,
      endDate: input.endDate,
      pricePerDay: input.pricePerDay,
      totalPrice: breakdown.totalPrice,
      breakdownJson: breakdown as any,
      status: isCard ? "paid_reserved" : "pending",
      paymentMethod: input.paymentMethod,
      paymentStatus: isCard ? "held_escrow" : "unpaid",
      escrowReleaseTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    await notificationService.notifyAgency(
      car.agencyId,
      isCard ? "Nouvelle réservation sécurisée (Escrow) 💳" : "Nouvelle demande de réservation 🗓️",
      `${renter.name} souhaite louer votre ${car.make} ${car.model} du ${input.startDate.toLocaleDateString("fr-FR")} au ${input.endDate.toLocaleDateString("fr-FR")}. Paiement : ${input.paymentMethod.toUpperCase()}.`,
      "booking"
    );

    return toDto(booking);
  },

  async update(id: string, input: UpdateBookingInput, requester: NonNullable<AuthenticatedRequest["user"]>) {
    const existing = await bookingRepository.findById(id);
    if (!existing) throw new NotFoundError("Réservation non trouvée.");

    const isOwnerAgency = requester.role === "agency" && requester.agencyId === existing.agencyId;
    const isRenter = requester.id === existing.renterId;
    const isPrivileged = requester.role === "admin" || requester.role === "superadmin";
    if (!isOwnerAgency && !isRenter && !isPrivileged) {
      throw new ForbiddenError();
    }

    const booking = await bookingRepository.update(id, {
      ...(input.status ? { status: input.status } : {}),
      ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
    });

    await notificationService.notifyUser(
      booking.renterId,
      `Statut réservation : ${booking.car.make} ${booking.car.model}`,
      `Le statut de votre location a été mis à jour : ${(input.status ?? booking.status).toUpperCase()} — Paiement : ${booking.paymentStatus.toUpperCase()}.`,
      "booking"
    );

    return toDto(booking);
  },
};
