import type { Payout, PayoutStatus, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { bookingRepository, type BookingWithRelations } from "../repositories/booking.repository";
import { payoutRepository } from "../repositories/payout.repository";
import { notificationService } from "./notification.service";
import { toBookingDto, type BookingDto } from "./booking.service";
import {
  autoReleaseTime,
  canConfirmPickup,
  canRelease,
  canReverse,
  splitCommission,
  statusAfterRelease,
} from "./escrow.service";
import { settingsService } from "./settings.service";
import { formatMAD } from "../../../shared/format";
import { ConflictError, ForbiddenError, NotFoundError } from "../lib/errors";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

export function toPayoutDto(payout: Payout) {
  return {
    id: payout.id,
    bookingId: payout.bookingId,
    agencyId: payout.agencyId,
    grossAmount: payout.grossAmount,
    commissionPct: payout.commissionPct,
    commissionAmount: payout.commissionAmount,
    netAmount: payout.netAmount,
    status: payout.status,
    releasedAt: payout.releasedAt?.toISOString(),
    autoReleased: payout.autoReleased,
    notes: payout.notes ?? undefined,
    createdAt: payout.createdAt.toISOString(),
  };
}

export type PayoutDto = ReturnType<typeof toPayoutDto>;

export const paymentService = {
  /**
   * The renter confirms they have the keys.
   *
   * This both starts the release and is the renter's own protection: until
   * they confirm, the agency's money is held, so an agency that never hands
   * the car over never gets paid before the 24 h timer at the earliest.
   */
  async confirmPickup(bookingId: string, requester: Requester): Promise<BookingDto> {
    const booking = await bookingRepository.findById(bookingId);
    if (!booking) throw new NotFoundError("Réservation introuvable.");

    if (booking.renterId !== requester.id && !isPrivileged(requester)) {
      throw new ForbiddenError("Seul le locataire peut confirmer la prise en charge.");
    }

    const check = canConfirmPickup({
      status: booking.status,
      startDate: booking.startDate,
      pickupConfirmedAt: booking.pickupConfirmedAt,
      now: new Date(),
    });
    if (!check.allowed) throw new ConflictError(check.reason!);

    const updated = await bookingRepository.update(bookingId, {
      status: "vehicle_picked_up",
      pickupConfirmedAt: new Date(),
      escrowReleaseTime: autoReleaseTime(booking.startDate),
    });

    await notificationService.notifyAgency(
      booking.agencyId,
      "Véhicule récupéré",
      `${booking.renter.name} a confirmé la prise en charge de ${booking.car.make} ${booking.car.model}. Le versement sera libéré sous peu.`,
      "booking"
    );

    return toBookingDto(updated);
  },

  /**
   * Releases held funds to the agency, net of commission.
   *
   * Idempotent by construction: the payout row is keyed on the booking, so a
   * retry after a timeout updates the same row rather than paying twice.
   */
  async release(
    booking: BookingWithRelations,
    options: { auto: boolean; releasedById?: string; notes?: string }
  ): Promise<{ booking: BookingDto; payout: PayoutDto }> {
    const eligibility = canRelease({
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      startDate: booking.startDate,
      pickupConfirmedAt: booking.pickupConfirmedAt,
      now: new Date(),
    });
    if (!eligibility.eligible) throw new ConflictError(eligibility.reason!);

    // Read at release time, not at module load: an admin can change the
    // rate from the back office and the next payout must use the new one.
    // Payouts already written keep the rate frozen into them.
    const split = splitCommission(booking.totalPrice, await settingsService.commissionPct());
    const now = new Date();

    const { updatedBooking, payout } = await prisma.$transaction(async (tx) => {
      const existing = await tx.payout.findUnique({ where: { bookingId: booking.id } });

      const payoutRow = existing
        ? await tx.payout.update({
            where: { id: existing.id },
            data: {
              status: "released",
              releasedAt: now,
              autoReleased: options.auto,
              ...(options.releasedById ? { releasedById: options.releasedById } : {}),
              ...(options.notes ? { notes: options.notes } : {}),
            },
          })
        : await tx.payout.create({
            data: {
              booking: { connect: { id: booking.id } },
              agency: { connect: { id: booking.agencyId } },
              grossAmount: split.grossAmount,
              commissionPct: split.commissionPct,
              commissionAmount: split.commissionAmount,
              netAmount: split.netAmount,
              status: "released",
              releasedAt: now,
              autoReleased: options.auto,
              ...(options.releasedById ? { releasedById: options.releasedById } : {}),
              ...(options.notes ? { notes: options.notes } : {}),
            },
          });

      const next = statusAfterRelease();
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { ...next, escrowReleaseTime: now },
        include: {
          car: true,
          renter: { select: { id: true, name: true, phone: true } },
        },
      });

      return { updatedBooking: updated, payout: payoutRow };
    });

    await notificationService.notifyUser(
      booking.renterId,
      "Versement effectué",
      `Le paiement de ${formatMAD(split.grossAmount)} pour ${booking.car.make} ${booking.car.model} a été reversé à l'agence.`,
      "booking"
    );
    await notificationService.notifyAgency(
      booking.agencyId,
      "Versement reçu",
      `${formatMAD(split.netAmount)} vous ont été versés (commission ${formatMAD(split.commissionAmount)}).`,
      "booking"
    );

    return { booking: toBookingDto(updatedBooking), payout: toPayoutDto(payout) };
  },

  /** Manual release by an agency (its own booking) or an admin (any). */
  async releaseByRequest(
    bookingId: string,
    requester: Requester,
    notes?: string
  ): Promise<{ booking: BookingDto; payout: PayoutDto }> {
    const booking = await bookingRepository.findById(bookingId);
    if (!booking) throw new NotFoundError("Réservation introuvable.");

    // An agency may ask for its own funds, but only once they are genuinely
    // due — `canRelease` still gates it. Previously any agency could release
    // any booking, including other agencies'.
    const isOwnAgency = requester.role === "agency" && requester.agencyId === booking.agencyId;
    if (!isOwnAgency && !isPrivileged(requester)) {
      throw new ForbiddenError("Vous ne pouvez pas débloquer ces fonds.");
    }

    return this.release(booking, {
      auto: false,
      releasedById: requester.id,
      ...(notes ? { notes } : {}),
    });
  },

  /**
   * Admin override: pull a payout back after the fact.
   * Used for disputes — the money is marked reversed and the booking returns
   * to a held state pending resolution.
   */
  async reverse(payoutId: string, requester: Requester, reason: string): Promise<PayoutDto> {
    if (!isPrivileged(requester)) {
      throw new ForbiddenError("Seul un administrateur peut annuler un versement.");
    }

    const payout = await payoutRepository.findById(payoutId);
    if (!payout) throw new NotFoundError("Versement introuvable.");

    const check = canReverse(payout.status);
    if (!check.allowed) throw new ConflictError(check.reason!);

    const [updated] = await prisma.$transaction([
      prisma.payout.update({
        where: { id: payoutId },
        data: { status: "reversed", releasedById: requester.id, notes: reason },
      }),
      prisma.booking.update({
        where: { id: payout.bookingId },
        data: { status: "approved", paymentStatus: "held_escrow" },
      }),
    ]);

    await notificationService.notifyAgency(
      payout.agencyId,
      "Versement suspendu",
      `Un versement de ${formatMAD(payout.netAmount)} a été suspendu par la plateforme : ${reason}`,
      "booking"
    );

    return toPayoutDto(updated);
  },

  /**
   * The scheduled job. Releases every hold whose 24 h timer has expired.
   *
   * Failures are recorded per booking rather than aborting the batch — one
   * bad row must not stop every other agency from being paid.
   */
  async runAutoRelease(now: Date = new Date()): Promise<{
    processed: number;
    released: number;
    skipped: Array<{ bookingId: string; reason: string }>;
  }> {
    const due = await bookingRepository.findEscrowDue(now);
    const skipped: Array<{ bookingId: string; reason: string }> = [];
    let released = 0;

    for (const booking of due) {
      try {
        await this.release(booking, { auto: true });
        released += 1;
      } catch (err) {
        skipped.push({
          bookingId: booking.id,
          reason: err instanceof Error ? err.message : "Erreur inconnue.",
        });
      }
    }

    return { processed: due.length, released, skipped };
  },

  /* --------------------------------------------------------- read models */

  async listPayouts(
    requester: Requester,
    filters: { status?: PayoutStatus; page: number; pageSize: number }
  ) {
    if (requester.role !== "agency" || !requester.agencyId) {
      throw new ForbiddenError("Réservé aux agences.");
    }

    const { items, total } = await payoutRepository.listForAgency(requester.agencyId, filters);
    return {
      items: items.map(toPayoutDto),
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    };
  },

  async earnings(requester: Requester) {
    if (requester.role !== "agency" || !requester.agencyId) {
      throw new ForbiddenError("Réservé aux agences.");
    }

    const summary = await payoutRepository.summariseForAgency(requester.agencyId);
    return {
      ...summary,
      commissionPct: await settingsService.commissionPct(),
      /** Money earned but still held — not yet spendable. */
      pendingNet: summary.pending.net,
      /** Money actually paid out to date. */
      releasedNet: summary.released.net,
    };
  },

  /** What a booking's payout looks like, for the parties to that booking. */
  async payoutForBooking(bookingId: string, requester: Requester): Promise<PayoutDto | null> {
    const booking = await bookingRepository.findById(bookingId);
    if (!booking) throw new NotFoundError("Réservation introuvable.");

    const isRenter = booking.renterId === requester.id;
    const isAgencySide = requester.role === "agency" && requester.agencyId === booking.agencyId;
    if (!isRenter && !isAgencySide && !isPrivileged(requester)) {
      throw new NotFoundError("Réservation introuvable.");
    }

    const payout = await payoutRepository.findByBookingId(bookingId);
    if (!payout) return null;

    // A renter has no business seeing the agency's commission split; they
    // see what they paid, which is the gross.
    if (isRenter && !isAgencySide && !isPrivileged(requester)) {
      return {
        ...toPayoutDto(payout),
        commissionPct: 0,
        commissionAmount: 0,
        netAmount: payout.grossAmount,
      };
    }

    return toPayoutDto(payout);
  },
};

export type PayoutCreateInput = Prisma.PayoutCreateInput;
