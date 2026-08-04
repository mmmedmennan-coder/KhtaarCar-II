import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { notificationService } from "../services/notification.service";
import { validate } from "../middleware/validate";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { NotFoundError } from "../lib/errors";

export const escrowRouter = Router();

const escrowActionSchema = z.object({
  bookingId: z.string().min(1),
  action: z.enum(["release", "hold", "refund"]),
});

escrowRouter.post(
  "/release",
  requireAuth,
  requireRole("admin", "superadmin", "agency"),
  validate(escrowActionSchema),
  asyncHandler(async (req, res) => {
    const { bookingId, action } = req.body;
    const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { car: true } });
    if (!booking) throw new NotFoundError("Réservation non trouvée.");

    let updated = booking;
    if (action === "release") {
      updated = await prisma.booking.update({
        where: { id: bookingId },
        data: { status: "payout_released", paymentStatus: "payout_released" },
        include: { car: true },
      });
      await notificationService.notifyUser(
        booking.renterId,
        "Fonds libérés (Escrow) 💸",
        `Le paiement Escrow de ${booking.totalPrice} MAD pour ${booking.car.make} ${booking.car.model} a été reversé à l'agence.`,
        "booking"
      );
    } else if (action === "hold") {
      updated = await prisma.booking.update({
        where: { id: bookingId },
        data: { paymentStatus: "held_escrow" },
        include: { car: true },
      });
    } else {
      updated = await prisma.booking.update({
        where: { id: bookingId },
        data: { status: "cancelled", paymentStatus: "refunded" },
        include: { car: true },
      });
      await notificationService.notifyUser(
        booking.renterId,
        "Remboursement effectué ↩️",
        `Le paiement Escrow de ${booking.totalPrice} MAD pour la réservation ${booking.id} a été recrédité.`,
        "booking"
      );
    }

    res.json(updated);
  })
);

export const cronRouter = Router();

/**
 * Auto-releases escrow-held payouts for approved bookings. In production
 * this should be triggered by a scheduled job (e.g. a Cloud Scheduler hit
 * or a queue worker), not by a client — guarded to admin/superadmin so it
 * can't be triggered by an arbitrary renter in the meantime.
 */
cronRouter.post(
  "/check-release",
  requireAuth,
  requireRole("admin", "superadmin"),
  asyncHandler(async (_req, res) => {
    const eligible = await prisma.booking.findMany({
      where: { paymentStatus: "held_escrow", status: "approved" },
    });

    for (const booking of eligible) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: "payout_released", paymentStatus: "payout_released" },
      });
      await notificationService.notifyUser(
        booking.renterId,
        "Auto-Release Escrow 🤖",
        `Le versement de ${booking.totalPrice} MAD (Réservation #${booking.id}) a été débloqué automatiquement.`,
        "booking"
      );
    }

    res.json({
      success: true,
      processedCount: eligible.length,
      timestamp: new Date().toISOString(),
      message: `${eligible.length} paiement(s) débloqué(s) avec succès.`,
    });
  })
);
