import type { Car } from "../../shared/api/cars";
import { enumerateDays, toIsoDay } from "../../../shared/format";

/**
 * Checkout rules, as pure functions.
 *
 * Everything the wizard needs to decide whether the user may continue lives
 * here, mirroring the server so the button state and the eventual API answer
 * agree. The server remains the authority.
 */

export const CHECKOUT_STEPS = ["dates", "options", "payment", "review"] as const;
export type CheckoutStep = (typeof CHECKOUT_STEPS)[number];

export const CHECKOUT_STEP_LABELS: Record<CheckoutStep, string> = {
  dates: "Dates",
  options: "Options",
  payment: "Paiement",
  review: "Récapitulatif",
};

export interface CheckoutValues {
  startDate: string;
  endDate: string;
  deliveryRequested: boolean;
  deliveryAddress: string;
  pickupLocation: string;
  paymentMethod: "card" | "cash" | "bank_transfer";
  acceptedPolicy: boolean;
}

export const emptyCheckout: CheckoutValues = {
  startDate: "",
  endDate: "",
  deliveryRequested: false,
  deliveryAddress: "",
  pickupLocation: "",
  paymentMethod: "card",
  acceptedPolicy: false,
};

/** Whole rental days for a date pair, or 0 when the pair is unusable. */
export function rentalDays(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const days = Math.ceil((end.getTime() - start.getTime()) / 86_400_000);
  return days > 0 ? days : 0;
}

/** Days in the requested window that the vehicle is already unavailable. */
export function unavailableDays(car: Pick<Car, "blockedDates">, values: CheckoutValues): string[] {
  if (rentalDays(values.startDate, values.endDate) === 0) return [];
  const blocked = new Set(car.blockedDates);
  return enumerateDays(`${values.startDate}T00:00:00Z`, `${values.endDate}T00:00:00Z`).filter((d) =>
    blocked.has(d)
  );
}

export function validateCheckoutStep(
  step: CheckoutStep,
  values: CheckoutValues,
  car: Pick<Car, "blockedDates" | "deliveryAvailable" | "minRentalDays" | "maxRentalDays">,
  today: string = toIsoDay(new Date())
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (step === "dates") {
    const days = rentalDays(values.startDate, values.endDate);

    if (!values.startDate) errors.startDate = "Choisissez une date de départ.";
    else if (values.startDate < today) errors.startDate = "La date de départ ne peut pas être dans le passé.";

    if (!values.endDate) errors.endDate = "Choisissez une date de retour.";
    else if (days === 0) errors.endDate = "La date de retour doit être postérieure à la date de départ.";

    if (days > 0) {
      if (days < car.minRentalDays) {
        errors.endDate = `La durée minimale de location est de ${car.minRentalDays} jour(s).`;
      } else if (days > car.maxRentalDays) {
        errors.endDate = `La durée maximale de location est de ${car.maxRentalDays} jour(s).`;
      } else {
        const clash = unavailableDays(car, values);
        if (clash.length > 0) {
          errors.endDate = `Indisponible du ${clash[0]} au ${clash[clash.length - 1]}.`;
        }
      }
    }
  }

  if (step === "options") {
    if (values.deliveryRequested) {
      if (!car.deliveryAvailable) {
        errors.deliveryRequested = "Ce véhicule n'est pas proposé avec livraison.";
      } else if (values.deliveryAddress.trim().length < 5) {
        errors.deliveryAddress = "Indiquez une adresse de livraison complète.";
      }
    }
  }

  if (step === "review" && !values.acceptedPolicy) {
    errors.acceptedPolicy = "Vous devez accepter les conditions d'annulation.";
  }

  return errors;
}

export function canSubmitCheckout(
  values: CheckoutValues,
  car: Pick<Car, "blockedDates" | "deliveryAvailable" | "minRentalDays" | "maxRentalDays">,
  today?: string
): boolean {
  return CHECKOUT_STEPS.every(
    (step) => Object.keys(validateCheckoutStep(step, values, car, today)).length === 0
  );
}

/** Maps the wizard state onto the create-booking payload. */
export function toBookingPayload(carId: string, values: CheckoutValues, negotiationId?: string) {
  const address = values.deliveryAddress.trim();
  const pickup = values.pickupLocation.trim();

  return {
    carId,
    startDate: values.startDate,
    endDate: values.endDate,
    paymentMethod: values.paymentMethod,
    deliveryRequested: values.deliveryRequested,
    ...(values.deliveryRequested && address ? { deliveryAddress: address } : {}),
    ...(pickup ? { pickupLocation: pickup } : {}),
    ...(negotiationId ? { negotiationId } : {}),
  };
}

/**
 * Plain-language summary of what the renter is agreeing to, built from the
 * vehicle's own policy. Shown before the confirm button, never after.
 */
export function describeCancellationPolicy(
  car: Pick<Car, "cancellationRefundPct" | "cancellationCutoffHours">
): string[] {
  return [
    "Annulation gratuite jusqu'à 7 jours avant le départ.",
    car.cancellationRefundPct > 0
      ? `Entre 7 jours et ${car.cancellationCutoffHours} h avant le départ : ${car.cancellationRefundPct} % remboursés.`
      : `Entre 7 jours et ${car.cancellationCutoffHours} h avant le départ : non remboursable.`,
    `Moins de ${car.cancellationCutoffHours} h avant le départ : non remboursable.`,
  ];
}
