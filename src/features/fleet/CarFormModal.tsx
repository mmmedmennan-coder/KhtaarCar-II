import { useEffect, useMemo, useState } from "react";
import { Modal } from "../../shared/components/ui/Modal";
import { Input } from "../../shared/components/ui/Input";
import { Select, Textarea } from "../../shared/components/ui/Select";
import { Button } from "../../shared/components/ui/Button";
import { useToast } from "../../shared/components/ui/Toast";
import { carsApi, type OwnedCar } from "../../shared/api/cars";
import { useApiErrors } from "../auth/useApiErrors";
import { formatMAD } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";
import {
  emptyForm,
  estimateMonthlyRevenue,
  formFromCar,
  STEP_LABELS,
  STEPS,
  stepForField,
  toCarInput,
  validateAll,
  validateStep,
  type FormValues,
  type Step,
} from "./carFormModel";

const CITIES = [
  "Casablanca",
  "Rabat",
  "Marrakech",
  "Tanger",
  "Agadir",
  "Fès",
  "Meknès",
  "Oujda",
  "Tétouan",
  "Essaouira",
];

/**
 * Four-step add/edit vehicle wizard.
 *
 * Steps mirror how an agency actually thinks about a listing — what the car
 * is, what it looks like, what it costs, what the rules are — and each step
 * validates only its own fields so the user is never blocked by a problem
 * two screens away.
 */
export function CarFormModal({
  open,
  onClose,
  car,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** Present when editing; absent when adding. */
  car?: OwnedCar;
  onSaved: (car: OwnedCar) => void;
}) {
  const [step, setStep] = useState<Step>("vehicle");
  const [values, setValues] = useState<FormValues>(emptyForm);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const { fieldErrors, formError, capture, reset: resetApiErrors } = useApiErrors();

  useEffect(() => {
    if (!open) return;
    setValues(car ? formFromCar(car) : emptyForm);
    setStep("vehicle");
    setLocalErrors({});
    resetApiErrors();
  }, [open, car, resetApiErrors]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setLocalErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
  };

  const errorFor = (field: keyof FormValues) => localErrors[field] ?? fieldErrors[field];
  const stepIndex = STEPS.indexOf(step);
  const isLastStep = stepIndex === STEPS.length - 1;

  const revenueEstimate = useMemo(() => estimateMonthlyRevenue(values), [values]);

  function goNext() {
    const problems = validateStep(step, values);
    if (Object.keys(problems).length > 0) {
      setLocalErrors(problems);
      return;
    }
    setStep(STEPS[stepIndex + 1]!);
  }

  async function handleSubmit() {
    const problems = validateAll(values);
    if (Object.keys(problems).length > 0) {
      setLocalErrors(problems);
      // Send the user to the first step that actually has a problem, rather
      // than showing an error they cannot see.
      const firstStep = stepForField(Object.keys(problems)[0]!);
      if (firstStep) setStep(firstStep);
      return;
    }

    resetApiErrors();
    setIsSubmitting(true);
    try {
      const payload = toCarInput(values);
      const saved = car ? await carsApi.update(car.id, payload) : await carsApi.create(payload);

      toast({
        title: car ? "Véhicule mis à jour" : "Véhicule enregistré",
        description: car
          ? "Vos modifications ont été enregistrées."
          : "Ajoutez ses documents pour pouvoir le publier.",
        variant: "success",
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      capture(err);
      // A server-side field error may belong to a step the user isn't on.
      const details = err && typeof err === "object" && "details" in err ? err.details : null;
      const firstField = details && typeof details === "object" ? Object.keys(details)[0] : undefined;
      const target = firstField ? stepForField(firstField) : undefined;
      if (target) setStep(target);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={car ? `Modifier ${car.make} ${car.model}` : "Ajouter un véhicule"}
      size="lg"
    >
      <div className="flex flex-col gap-5 p-5">
        <nav className="flex gap-1" aria-label="Étapes">
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              aria-current={s === step ? "step" : undefined}
              className={cn(
                "flex-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors",
                s === step
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : i < stepIndex
                    ? "bg-[var(--surface-hover)] text-[var(--text-primary)]"
                    : "bg-[var(--surface-hover)] text-[var(--text-tertiary)]"
              )}
            >
              {i + 1}. {STEP_LABELS[s]}
            </button>
          ))}
        </nav>

        {formError && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
            {formError}
          </p>
        )}

        {step === "vehicle" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Marque" value={values.make} onChange={(e) => set("make", e.target.value)} error={errorFor("make")} required />
            <Input label="Modèle" value={values.model} onChange={(e) => set("model", e.target.value)} error={errorFor("model")} required />
            <Input label="Année" type="number" value={values.year} onChange={(e) => set("year", e.target.value)} error={errorFor("year")} required />
            <Select label="Catégorie" value={values.category} onChange={(e) => set("category", e.target.value)}>
              {["Economy", "Sedan", "SUV", "Luxury", "Electric"].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Select label="Boîte de vitesses" value={values.transmission} onChange={(e) => set("transmission", e.target.value)}>
              <option value="Manual">Manuelle</option>
              <option value="Automatic">Automatique</option>
            </Select>
            <Select label="Carburant" value={values.fuel} onChange={(e) => set("fuel", e.target.value)}>
              <option value="Diesel">Diesel</option>
              <option value="Gasoline">Essence</option>
              <option value="Hybrid">Hybride</option>
              <option value="Electric">Électrique</option>
            </Select>
            <Input label="Places" type="number" value={values.seats} onChange={(e) => set("seats", e.target.value)} error={errorFor("seats")} required />
            <Select label="Ville" value={values.city} onChange={(e) => set("city", e.target.value)}>
              <option value="">Choisir une ville…</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Input label="Immatriculation" value={values.plate} onChange={(e) => set("plate", e.target.value)} hint="Visible par vous seul" />
            <Input label="Kilométrage" type="number" value={values.mileageKm} onChange={(e) => set("mileageKm", e.target.value)} error={errorFor("mileageKm")} />
            <div className="sm:col-span-2">
              <Textarea label="Description" value={values.description} onChange={(e) => set("description", e.target.value)} />
            </div>
            {errorFor("city") && <p className="text-xs text-red-500 sm:col-span-2" role="alert">{errorFor("city")}</p>}
          </div>
        )}

        {step === "media" && (
          <div className="flex flex-col gap-4">
            <Input
              label="Photo principale"
              value={values.imageUrl}
              onChange={(e) => set("imageUrl", e.target.value)}
              error={errorFor("imageUrl")}
              placeholder="https://…"
              hint="Lien HTTPS vers l'image téléversée"
              required
            />
            <Textarea
              label="Photos supplémentaires"
              value={values.images}
              onChange={(e) => set("images", e.target.value)}
              error={errorFor("images")}
              placeholder={"https://…\nhttps://…"}
            />
            <Textarea
              label="Vidéos"
              value={values.videos}
              onChange={(e) => set("videos", e.target.value)}
              error={errorFor("videos")}
            />
            <Input
              label="Équipements"
              value={values.features}
              onChange={(e) => set("features", e.target.value)}
              hint="Séparés par des virgules : Climatisation, GPS, Bluetooth"
            />
          </div>
        )}

        {step === "pricing" && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Mode" value={values.mode} onChange={(e) => set("mode", e.target.value)}>
                <option value="RENT">Location uniquement</option>
                <option value="SELL">Vente uniquement</option>
                <option value="BOTH">Location et vente</option>
              </Select>
              <Input label="Prix par jour (MAD)" type="number" value={values.basePrice} onChange={(e) => set("basePrice", e.target.value)} error={errorFor("basePrice")} required />
              <Input
                label="Prix plancher négociable (MAD)"
                type="number"
                value={values.minPrice}
                onChange={(e) => set("minPrice", e.target.value)}
                error={errorFor("minPrice")}
                hint="Jamais affiché aux locataires"
                required
              />
              {(values.mode === "SELL" || values.mode === "BOTH") && (
                <Input label="Prix de vente (MAD)" type="number" value={values.salePrice} onChange={(e) => set("salePrice", e.target.value)} error={errorFor("salePrice")} required />
              )}
              <Input label="Majoration week-end (%)" type="number" value={values.weekendSurchargePct} onChange={(e) => set("weekendSurchargePct", e.target.value)} error={errorFor("weekendSurchargePct")} />
              <Input label="Remise dès 7 jours (%)" type="number" value={values.weeklyDiscountPct} onChange={(e) => set("weeklyDiscountPct", e.target.value)} error={errorFor("weeklyDiscountPct")} />
              <Input label="Remise dès 30 jours (%)" type="number" value={values.monthlyDiscountPct} onChange={(e) => set("monthlyDiscountPct", e.target.value)} error={errorFor("monthlyDiscountPct")} />
            </div>

            <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-primary)" }}>
              <input
                type="checkbox"
                checked={values.deliveryAvailable}
                onChange={(e) => set("deliveryAvailable", e.target.checked)}
              />
              Proposer la livraison
            </label>
            {values.deliveryAvailable && (
              <Input label="Frais de livraison (MAD)" type="number" value={values.deliveryFee} onChange={(e) => set("deliveryFee", e.target.value)} error={errorFor("deliveryFee")} />
            )}

            <div className="rounded-lg p-3" style={{ background: "var(--surface-hover)" }}>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Revenu mensuel estimé à 60&nbsp;% d'occupation
              </p>
              <p className="font-display text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
                {formatMAD(revenueEstimate)}
              </p>
            </div>
          </div>
        )}

        {step === "policy" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Type de réservation" value={values.bookingFlow} onChange={(e) => set("bookingFlow", e.target.value)}>
              <option value="instant">Instantanée — confirmée automatiquement</option>
              <option value="manual">Sur validation — vous approuvez chaque demande</option>
            </Select>
            <Input label="Durée minimale (jours)" type="number" value={values.minRentalDays} onChange={(e) => set("minRentalDays", e.target.value)} error={errorFor("minRentalDays")} />
            <Input label="Durée maximale (jours)" type="number" value={values.maxRentalDays} onChange={(e) => set("maxRentalDays", e.target.value)} error={errorFor("maxRentalDays")} />
            <Input label="Remboursement en cas d'annulation (%)" type="number" value={values.cancellationRefundPct} onChange={(e) => set("cancellationRefundPct", e.target.value)} error={errorFor("cancellationRefundPct")} />
            <Input
              label="Annulation non remboursable (heures avant départ)"
              type="number"
              value={values.cancellationCutoffHours}
              onChange={(e) => set("cancellationCutoffHours", e.target.value)}
              error={errorFor("cancellationCutoffHours")}
            />
          </div>
        )}

        <footer className="flex justify-between gap-2 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <Button
            type="button"
            variant="outline"
            onClick={() => (stepIndex === 0 ? onClose() : setStep(STEPS[stepIndex - 1]!))}
          >
            {stepIndex === 0 ? "Annuler" : "Retour"}
          </Button>

          {isLastStep ? (
            <Button type="button" onClick={handleSubmit} loading={isSubmitting}>
              {car ? "Enregistrer" : "Créer le véhicule"}
            </Button>
          ) : (
            <Button type="button" onClick={goNext}>
              Continuer
            </Button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
