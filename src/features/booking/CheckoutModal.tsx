import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Info } from "lucide-react";
import { Modal } from "../../shared/components/ui/Modal";
import { Input } from "../../shared/components/ui/Input";
import { Select } from "../../shared/components/ui/Select";
import { Button } from "../../shared/components/ui/Button";
import { useToast } from "../../shared/components/ui/Toast";
import { bookingsApi, type Booking } from "../../shared/api/bookings";
import type { Car, PriceQuote } from "../../shared/api/cars";
import { useApiErrors } from "../auth/useApiErrors";
import { formatDate, formatMAD, toIsoDay } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";
import {
  CHECKOUT_STEPS,
  CHECKOUT_STEP_LABELS,
  canSubmitCheckout,
  describeCancellationPolicy,
  emptyCheckout,
  rentalDays,
  toBookingPayload,
  validateCheckoutStep,
  type CheckoutStep,
  type CheckoutValues,
} from "./checkoutModel";

type Quote = Omit<PriceQuote, "carId" | "available">;

/**
 * Four-step checkout: dates, options, payment, review.
 *
 * The total is re-fetched from the server whenever an input that affects it
 * changes, and the review step shows that server number — never a locally
 * recomputed one — so what the renter confirms is exactly what is charged.
 */
export function CheckoutModal({
  car,
  open,
  onClose,
  negotiationId,
  onBooked,
}: {
  car: Car | null;
  open: boolean;
  onClose: () => void;
  negotiationId?: string;
  onBooked?: (booking: Booking) => void;
}) {
  const { toast } = useToast();
  const { fieldErrors, formError, capture, reset: resetApiErrors } = useApiErrors();
  const [step, setStep] = useState<CheckoutStep>("dates");
  const [values, setValues] = useState<CheckoutValues>(emptyCheckout);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [isQuoting, setQuoting] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<Booking | null>(null);

  const today = toIsoDay(new Date());

  useEffect(() => {
    if (!open) return;
    setStep("dates");
    setValues(emptyCheckout);
    setLocalErrors({});
    setQuote(null);
    setConfirmed(null);
    resetApiErrors();
  }, [open, car?.id, resetApiErrors]);

  const set = <K extends keyof CheckoutValues>(key: K, value: CheckoutValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setLocalErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  const days = rentalDays(values.startDate, values.endDate);
  const datesUsable =
    car !== null && Object.keys(validateCheckoutStep("dates", values, car, today)).length === 0;

  const fetchQuote = useCallback(async () => {
    if (!car || !datesUsable) {
      setQuote(null);
      return;
    }
    setQuoting(true);
    try {
      setQuote(
        await bookingsApi.calculate({
          carId: car.id,
          startDate: values.startDate,
          endDate: values.endDate,
          deliveryRequested: values.deliveryRequested,
          ...(negotiationId ? { negotiationId } : {}),
        })
      );
    } catch {
      // A failed quote is not fatal mid-wizard; the review step re-requests
      // it, and the server prices the booking authoritatively regardless.
      setQuote(null);
    } finally {
      setQuoting(false);
    }
  }, [car, datesUsable, values.startDate, values.endDate, values.deliveryRequested, negotiationId]);

  useEffect(() => {
    void fetchQuote();
  }, [fetchQuote]);

  const errorFor = (field: string) => localErrors[field] ?? fieldErrors[field];
  const stepIndex = CHECKOUT_STEPS.indexOf(step);
  const policyLines = useMemo(() => (car ? describeCancellationPolicy(car) : []), [car]);

  function goNext() {
    if (!car) return;
    const problems = validateCheckoutStep(step, values, car, today);
    if (Object.keys(problems).length > 0) {
      setLocalErrors(problems);
      return;
    }
    setStep(CHECKOUT_STEPS[stepIndex + 1]!);
  }

  async function submit() {
    if (!car) return;
    const problems = validateCheckoutStep("review", values, car, today);
    if (Object.keys(problems).length > 0) {
      setLocalErrors(problems);
      return;
    }

    resetApiErrors();
    setSubmitting(true);
    try {
      const booking = await bookingsApi.create(toBookingPayload(car.id, values, negotiationId));
      setConfirmed(booking);
      onBooked?.(booking);
      toast({
        title: booking.status === "pending" ? "Demande envoyée" : "Réservation confirmée",
        description:
          booking.status === "pending"
            ? "L'agence doit valider votre demande."
            : "Votre véhicule est réservé.",
        variant: "success",
      });
    } catch (err) {
      capture(err);
      // Date clashes surface as a 409 while the user sits on the review step;
      // send them back to fix the dates rather than leaving them stuck.
      if (err instanceof Error && /disponible/i.test(err.message)) setStep("dates");
    } finally {
      setSubmitting(false);
    }
  }

  if (!car) return null;

  if (confirmed) {
    return (
      <Modal open={open} onClose={onClose} title="Réservation confirmée" size="md">
        <div className="flex flex-col items-center gap-4 p-8 text-center">
          <CheckCircle2 size={44} className="text-emerald-500" aria-hidden="true" />
          <div>
            <p className="font-display text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
              {confirmed.status === "pending" ? "Demande envoyée" : "C'est réservé !"}
            </p>
            <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
              {confirmed.carMake} {confirmed.carModel}, du {formatDate(confirmed.startDate)} au{" "}
              {formatDate(confirmed.endDate)}.
            </p>
          </div>
          <p className="font-display text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
            {formatMAD(confirmed.totalPrice)}
          </p>
          <Button onClick={onClose}>Fermer</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={`Réserver ${car.make} ${car.model}`} size="md">
      <div className="flex flex-col gap-5 p-5">
        <nav className="flex gap-1" aria-label="Étapes">
          {CHECKOUT_STEPS.map((s, i) => (
            <span
              key={s}
              aria-current={s === step ? "step" : undefined}
              className={cn(
                "flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-medium",
                s === step
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-tertiary)]"
              )}
            >
              {i + 1}. {CHECKOUT_STEP_LABELS[s]}
            </span>
          ))}
        </nav>

        {formError && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
            {formError}
          </p>
        )}

        {step === "dates" && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Date de départ"
                type="date"
                min={today}
                value={values.startDate}
                onChange={(e) => set("startDate", e.target.value)}
                error={errorFor("startDate")}
              />
              <Input
                label="Date de retour"
                type="date"
                min={values.startDate || today}
                value={values.endDate}
                onChange={(e) => set("endDate", e.target.value)}
                error={errorFor("endDate")}
              />
            </div>
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              Durée minimale {car.minRentalDays} jour(s), maximale {car.maxRentalDays} jour(s).
              {days > 0 && ` Durée choisie : ${days} jour(s).`}
            </p>
          </div>
        )}

        {step === "options" && (
          <div className="flex flex-col gap-4">
            <Input
              label="Lieu de prise en charge (optionnel)"
              value={values.pickupLocation}
              onChange={(e) => set("pickupLocation", e.target.value)}
              placeholder={`Agence — ${car.city}`}
            />

            {car.deliveryAvailable ? (
              <>
                <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
                  <input
                    type="checkbox"
                    checked={values.deliveryRequested}
                    onChange={(e) => set("deliveryRequested", e.target.checked)}
                  />
                  Livraison à mon adresse (+{formatMAD(car.deliveryFee)})
                </label>
                {values.deliveryRequested && (
                  <Input
                    label="Adresse de livraison"
                    value={values.deliveryAddress}
                    onChange={(e) => set("deliveryAddress", e.target.value)}
                    error={errorFor("deliveryAddress")}
                  />
                )}
              </>
            ) : (
              <p className="flex items-start gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                Ce véhicule se récupère uniquement à l'agence.
              </p>
            )}
          </div>
        )}

        {step === "payment" && (
          <div className="flex flex-col gap-4">
            <Select
              label="Moyen de paiement"
              value={values.paymentMethod}
              onChange={(e) => set("paymentMethod", e.target.value as CheckoutValues["paymentMethod"])}
            >
              <option value="card">Carte bancaire — paiement immédiat, fonds séquestrés</option>
              <option value="cash">Espèces — à la remise des clés</option>
              <option value="bank_transfer">Virement bancaire</option>
            </Select>
            <p className="flex items-start gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              {values.paymentMethod === "card"
                ? "Le montant est retenu par la plateforme et versé à l'agence après la remise du véhicule."
                : "Vous réglerez directement l'agence ; aucune retenue n'est effectuée maintenant."}
            </p>
          </div>
        )}

        {step === "review" && (
          <div className="flex flex-col gap-4">
            <dl className="flex flex-col gap-1 text-sm">
              <Row label="Véhicule" value={`${car.make} ${car.model}`} />
              <Row label="Du" value={formatDate(`${values.startDate}T00:00:00Z`)} />
              <Row label="Au" value={formatDate(`${values.endDate}T00:00:00Z`)} />
              {values.deliveryRequested && <Row label="Livraison" value={values.deliveryAddress} />}
            </dl>

            <div className="rounded-lg p-3" style={{ background: "var(--surface-hover)" }}>
              {isQuoting && (
                <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                  Calcul du prix…
                </p>
              )}
              {quote && (
                <dl className="flex flex-col gap-1 text-sm">
                  <Row label={`${quote.days} jour(s) × ${formatMAD(quote.pricePerDay)}`} value={formatMAD(quote.baseSubtotal)} />
                  {quote.weekendSurchargeTotal > 0 && (
                    <Row label={`Majoration week-end (${quote.weekendDays} j)`} value={formatMAD(quote.weekendSurchargeTotal)} />
                  )}
                  {quote.longTermDiscount > 0 && (
                    <Row
                      label={quote.discountTier === "monthly" ? "Remise longue durée" : "Remise hebdomadaire"}
                      value={`-${formatMAD(quote.longTermDiscount)}`}
                    />
                  )}
                  {quote.deliveryFee > 0 && <Row label="Livraison" value={formatMAD(quote.deliveryFee)} />}
                  <Row label="TVA (20 %)" value={formatMAD(quote.taxes)} />
                  <div className="mt-1 border-t pt-2" style={{ borderColor: "var(--border-subtle)" }}>
                    <Row label="Total" value={formatMAD(quote.totalPrice)} strong />
                  </div>
                </dl>
              )}
              {!quote && !isQuoting && (
                <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                  Le montant définitif sera confirmé par le serveur à la validation.
                </p>
              )}
            </div>

            <div className="rounded-lg p-3" style={{ background: "var(--surface-hover)" }}>
              <p className="mb-1 text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                Conditions d'annulation
              </p>
              <ul className="flex flex-col gap-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                {policyLines.map((line) => (
                  <li key={line}>• {line}</li>
                ))}
              </ul>
            </div>

            <label className="flex items-start gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
              <input
                type="checkbox"
                className="mt-1"
                checked={values.acceptedPolicy}
                onChange={(e) => set("acceptedPolicy", e.target.checked)}
              />
              J'ai lu et j'accepte les conditions d'annulation de ce véhicule.
            </label>
            {errorFor("acceptedPolicy") && (
              <p className="text-xs text-red-500" role="alert">
                {errorFor("acceptedPolicy")}
              </p>
            )}
          </div>
        )}

        <footer className="flex justify-between gap-2 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <Button
            variant="outline"
            onClick={() => (stepIndex === 0 ? onClose() : setStep(CHECKOUT_STEPS[stepIndex - 1]!))}
          >
            {stepIndex === 0 ? "Annuler" : "Retour"}
          </Button>

          {step === "review" ? (
            <Button
              onClick={submit}
              loading={isSubmitting}
              disabled={!canSubmitCheckout(values, car, today)}
            >
              Confirmer la réservation
            </Button>
          ) : (
            <Button onClick={goNext}>Continuer</Button>
          )}
        </footer>
      </div>
    </Modal>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt style={{ color: "var(--text-secondary)" }}>{label}</dt>
      <dd
        className={strong ? "font-display text-lg font-semibold" : undefined}
        style={{ color: "var(--text-primary)" }}
      >
        {value}
      </dd>
    </div>
  );
}
